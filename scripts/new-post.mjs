import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const unlisted = args.includes('--unlisted');
const titleParts = args.filter((a) => a !== '--unlisted');
const title = titleParts.join(' ').trim() || 'Untitled Post';

const today = new Date().toISOString().slice(0, 10);
const slug = unlisted
  ? `u-${crypto.randomBytes(12).toString('hex')}`
  : `${today}-${crypto.randomBytes(3).toString('hex')}`;

const postsDir = path.resolve('src/content/posts');
fs.mkdirSync(postsDir, { recursive: true });

const filePath = path.join(postsDir, `${slug}.md`);
const content = `---
title: "${title.replace(/"/g, '\\"')}"
description: ""
pubDate: ${today}
tags: []
unlisted: ${unlisted}
draft: false
---

ここに本文を書きます。
`;

fs.writeFileSync(filePath, content, 'utf8');
console.log(`Created: ${filePath}`);
console.log(`URL: /posts/${slug}/`);
