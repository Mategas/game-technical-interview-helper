// Placeholder: replaced by the real content pipeline in M1.
import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('public/content', { recursive: true });
writeFileSync('public/content/index.json', JSON.stringify({ topics: [], classes: [] }));
console.log('content: placeholder index written');
