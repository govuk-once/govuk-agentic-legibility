# Writes a copy of otel/collector.aws.yaml that sends everything to the fake AWS endpoint. It only changes the
# endpoints, shortens the batch timeouts and drops the ECS detector, which cannot work outside ECS, so the check runs
# the real pipelines, processors and filters. Used by otel/test/run.sh.
import sys

import yaml

source, destination = sys.argv[1], sys.argv[2]
config = yaml.safe_load(open(source))

for name, exporter in config['exporters'].items():
    if name.startswith('awss3/'):
        exporter['s3uploader']['endpoint'] = 'http://localhost:4566'
        exporter['s3uploader']['s3_force_path_style'] = True
    elif name in ('awsemf', 'awscloudwatchlogs'):
        exporter['endpoint'] = 'http://localhost:4566'

config['processors']['batch/s3']['timeout'] = '2s'
config['processors']['batch']['timeout'] = '1s'
config['processors']['resourcedetection']['detectors'] = ['env']

yaml.safe_dump(config, open(destination, 'w'), sort_keys=False)
