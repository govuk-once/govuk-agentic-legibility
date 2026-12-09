# Checks what the fake AWS endpoint received during otel/test/run.sh, and exits with an error if anything expected is
# missing or anything private got through. The folder the fake endpoint wrote to is the first argument.
import collections
import glob
import gzip
import json
import sys

out = sys.argv[1]
problems = []

# S3: every signal, under its own prefix, with the Hive-style partitions Athena reads.
keys = open(f'{out}/s3-keys.txt').read().split()
for signal in ('traces', 'metrics', 'logs'):
    matching = [key for key in keys if f'/telemetry/{signal}/year=' in key and key.endswith('.json.gz')]
    print(f'S3 {signal}: {len(matching)} object(s)')
    if not matching:
        problems.append(f'no {signal} in S3')

stored = ''
span_names = collections.Counter()
for path in glob.glob(f'{out}/s3/*.bin'):
    text = gzip.decompress(open(path, 'rb').read()).decode()
    stored += text
    for resource in json.loads(text).get('resourceSpans', []):
        for scope in resource['scopeSpans']:
            span_names.update(span['name'] for span in scope['spans'])
print('Spans in S3:', dict(span_names))
for expected in ('sveltekit.form_action', 'draft.generate', 'links.read', 'link.fetch'):
    if expected not in span_names:
        problems.append(f'no {expected} span in S3')
if not any(name.startswith('chat ') for name in span_names):
    problems.append('no chat span in S3')

# CloudWatch: the declared metrics with their dimension sets, and the error log.
metrics = set()
undeclared = 0
app_logs = 0
for line in open(f'{out}/logs-api.jsonl'):
    request = json.loads(line)
    stored += request['body']
    body = json.loads(request['body'] or '{}')
    for event in body.get('logEvents', []):
        if body.get('logGroupName', '').endswith('/metrics'):
            message = json.loads(event['message'])
            if '_aws' not in message:
                undeclared += 1
                continue
            for declaration in message['_aws']['CloudWatchMetrics']:
                for metric in declaration['Metrics']:
                    metrics.add((metric['Name'], json.dumps(declaration['Dimensions'])))
        else:
            app_logs += 1

print('CloudWatch metrics:')
for name, dimensions in sorted(metrics):
    print(f'  {name} {dimensions}')
names = {name for name, _ in metrics}
for expected in ('http.server.request.duration', 'app.draft.generations', 'gen_ai.client.operation.duration', 'app.link.fetches'):
    if expected not in names:
        problems.append(f'no {expected} metric in CloudWatch')
if undeclared:
    problems.append(f'{undeclared} metric event(s) in CloudWatch that are not declared, which the filter should have dropped')
print('App log events in CloudWatch:', app_logs)
if not app_logs:
    problems.append('no app log events in CloudWatch')

# Privacy: the run posts PRIVATE- markers in the name, description and a link's query string.
leaks = stored.count('PRIVATE-')
print('Private markers found:', leaks)
if leaks:
    problems.append(f'{leaks} private marker(s) were stored')

if problems:
    print('\nFAILED:\n  ' + '\n  '.join(problems))
    sys.exit(1)
print('\nPASSED')
