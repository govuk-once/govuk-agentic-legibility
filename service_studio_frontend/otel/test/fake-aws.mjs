// A fake AWS endpoint for checking otel/collector.aws.yaml without an AWS account. It answers CloudWatch Logs calls
// and S3 uploads, and saves every request to the folder given as the first argument, so check.py can look at what
// would have been sent. Used by otel/test/run.sh.
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { gunzipSync } from 'node:zlib';

const out = process.argv[2];
mkdirSync(`${out}/s3`, { recursive: true });
let uploads = 0;

createServer((request, response) => {
	const chunks = [];
	request.on('data', (chunk) => chunks.push(chunk));
	request.on('end', () => {
		let body = Buffer.concat(chunks);
		const target = request.headers['x-amz-target'];

		if (target) {
			if (request.headers['content-encoding'] === 'gzip') body = gunzipSync(body);
			appendFileSync(`${out}/logs-api.jsonl`, JSON.stringify({ target, body: body.toString() }) + '\n');
			response.writeHead(200, { 'content-type': 'application/x-amz-json-1.1' }).end('{}');
		} else if (request.method === 'PUT') {
			appendFileSync(`${out}/s3-keys.txt`, decodeURIComponent(request.url.split('?')[0]) + '\n');
			writeFileSync(`${out}/s3/${uploads++}.bin`, body);
			response.writeHead(200, { etag: '"fake"' }).end();
		} else {
			appendFileSync(`${out}/other.txt`, `${request.method} ${request.url}\n`);
			response.writeHead(200).end();
		}
	});
}).listen(4566, () => console.log('Fake AWS listening on 4566'));
