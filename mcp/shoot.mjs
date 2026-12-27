// A picture without an MCP client: npm run shoot -- picture.jpg '{"subjects":[{"preset":"smith"}],"views":["front","face"]}'
import { writeFile } from 'node:fs/promises';
import { LabCamera } from './LabCamera.mjs';

const camera = new LabCamera();
try {
  const jobs = process.argv.slice(2);
  for (let i = 0; i < jobs.length; i += 2) {
    const { image, notes, manifest } = await camera.call('photograph', { subjects: [{}], views: ['front'], width: 380, height: 560, ...JSON.parse(jobs[i + 1] ?? '{}') });
    await writeFile(jobs[i], Buffer.from(image, 'base64'));
    await writeFile(jobs[i] + '.json', JSON.stringify(manifest,null,2));
    console.log([jobs[i], ...notes].join('\n  '));
  }
} finally {
  await camera.close();
}
