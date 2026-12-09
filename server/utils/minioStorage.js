import fs from 'fs';
import path from 'path';

/**
 * MinIO 对象存储封装（可选启用）。
 * - 配置齐全（MINIO_ENDPOINT/ACCESS_KEY/SECRET_KEY/BUCKET）才启用；缺任一则降级为纯本地磁盘，历史行为不变。
 * - object key 直接使用相对 uploads 的 storageKey（如 resources/2026-12/xxx.png），与 /uploads/<key> URL 一一对应。
 * - 写入失败不阻断主流程：本地文件仍在，MinIO 只是持久化副本；读取端本地缺失时兜底从 MinIO 拉。
 */
let _client = null;
let _enabled = null;
let _bucket = null;

// 兼容两种配置写法：纯主机 `192.168.2.142` + 独立端口；或完整 URL `http://192.168.2.142:9100`
// （系统里可能残留 MINIO_ENDPOINT 完整 URL 的环境变量，dotenv 默认不覆盖，需在此归一化）
const parseEndpoint = (raw) => {
  let s = String(raw || '').trim();
  let ssl = null;
  if (/^https?:\/\//i.test(s)) {
    ssl = /^https:\/\//i.test(s);
    s = s.replace(/^https?:\/\//i, '');
  }
  let port = null;
  const m = s.match(/^(.*?):(\d+)$/);
  if (m) { s = m[1]; port = Number(m[2]); }
  s = s.replace(/\/+$/, '');
  return { host: s, port, ssl };
};

const config = () => {
  const ep = parseEndpoint(process.env.MINIO_ENDPOINT || '');
  const sslRaw = process.env.MINIO_USE_SSL;
  return {
    endPoint: ep.host,
    port: ep.port != null ? ep.port : Number(process.env.MINIO_PORT || 9000),
    useSSL: ep.ssl != null ? ep.ssl : (sslRaw != null ? String(sslRaw) === 'true' : false),
    accessKey: process.env.MINIO_ACCESS_KEY || '',
    secretKey: process.env.MINIO_SECRET_KEY || '',
    bucket: process.env.MINIO_BUCKET || 'qygl-files'
  };
};

export const isMinioEnabled = () => {
  if (_enabled !== null) return _enabled;
  // 显式开关：只有 MINIO_ENABLED=true 才启用。避免本地开发误把附件写进生产桶。
  if (String(process.env.MINIO_ENABLED || 'false') !== 'true') {
    _enabled = false;
    return false;
  }
  const c = config();
  _enabled = !!(c.endPoint && c.accessKey && c.secretKey && c.bucket);
  return _enabled;
};

const getClient = () => {
  if (_client) return _client;
  if (!isMinioEnabled()) return null;
  // 动态 import，避免未安装 minio 包时启动崩溃
  try {
    const mod = loadMinio();
    const c = config();
    _bucket = c.bucket;
    _client = new mod.Client({
      endPoint: c.endPoint, port: c.port, useSSL: c.useSSL,
      accessKey: c.accessKey, secretKey: c.secretKey
    });
    return _client;
  } catch (e) {
    console.error('[minio] 客户端初始化失败，降级本地磁盘:', e.message);
    _enabled = false;
    return null;
  }
};

// ESM 下用 createRequire 惰性加载 CommonJS 的 minio 包（包本身是 CJS）
import { createRequire } from 'module';
const _require = createRequire(import.meta.url);
let _minioMod = null;
const loadMinio = () => {
  if (_minioMod) return _minioMod;
  _minioMod = _require('minio');
  return _minioMod;
};

const normKey = (key) => String(key || '').replace(/\\/g, '/').replace(/^\/+/, '');

/** 确保桶存在（首次写入前调用一次，幂等） */
let _bucketReady = false;
const ensureBucket = async (client) => {
  if (_bucketReady) return;
  const exists = await client.bucketExists(_bucket);
  if (!exists) await client.makeBucket(_bucket);
  _bucketReady = true;
};

/** 从本地文件路径上传；成功返回 true，失败返回 false（不抛错，不阻断主流程） */
export const putFile = async (key, filePath) => {
  const client = getClient();
  if (!client) return false;
  try {
    await ensureBucket(client);
    const k = normKey(key);
    const stat = fs.statSync(filePath);
    const stream = fs.createReadStream(filePath);
    await client.putObject(_bucket, k, stream, stat.size);
    return true;
  } catch (e) {
    console.error('[minio] putFile 失败:', key, e.message);
    return false;
  }
};

/** 从 Buffer 上传 */
export const putBuffer = async (key, buffer, size) => {
  const client = getClient();
  if (!client) return false;
  try {
    await ensureBucket(client);
    await client.putObject(_bucket, normKey(key), buffer, size || buffer.length);
    return true;
  } catch (e) {
    console.error('[minio] putBuffer 失败:', key, e.message);
    return false;
  }
};

/** 从分片文件合并流式上传（大文件完整上传） */
export const putChunks = async (key, partPaths, totalSize) => {
  const client = getClient();
  if (!client) return false;
  try {
    await ensureBucket(client);
    const { Readable } = await import('stream');
    const gen = (async function* () {
      for (const p of partPaths) {
        const buf = fs.readFileSync(p);
        yield buf;
      }
    })();
    await client.putObject(_bucket, normKey(key), Readable.from(gen), totalSize);
    return true;
  } catch (e) {
    console.error('[minio] putChunks 失败:', key, e.message);
    return false;
  }
};

/** 取对象流（读取端兜底用） */
export const getObjectStream = async (key) => {
  const client = getClient();
  if (!client) return null;
  try {
    return await client.getObject(_bucket, normKey(key));
  } catch (e) {
    return null;
  }
};

/** 对象是否存在；返回 {size, etag} 或 null（迁移校验需要 size） */
export const statObject = async (key) => {
  const client = getClient();
  if (!client) return null;
  try {
    const st = await client.statObject(_bucket, normKey(key));
    return { size: st.size, etag: st.etag, lastModified: st.lastModified };
  } catch (e) {
    return null;
  }
};

/** 对象是否存在 */
export const objectExists = async (key) => !!(await statObject(key));

/** 删除对象 */
export const removeObject = async (key) => {
  const client = getClient();
  if (!client) return false;
  try {
    await client.removeObject(_bucket, normKey(key));
    return true;
  } catch (e) {
    console.error('[minio] removeObject 失败:', key, e.message);
    return false;
  }
};

/** 批量删除本地文件（迁移后在确认 MinIO 副本存在时调用） */
export const removeObjects = async (keys) => {
  const client = getClient();
  if (!client) return false;
  try {
    const objects = keys.map(k => normKey(k));
    await client.removeObjects(_bucket, objects);
    return true;
  } catch (e) {
    console.error('[minio] removeObjects 失败:', e.message);
    return false;
  }
};

/** 列出桶内所有对象（迁移校验用） */
export const listObjects = async (prefix = '') => {
  const client = getClient();
  if (!client) return [];
  const out = [];
  try {
    const stream = client.listObjectsV2(_bucket, prefix, true);
    for await (const obj of stream) out.push(obj.name);
  } catch (e) {
    console.error('[minio] listObjects 失败:', e.message);
  }
  return out;
};

export const getBucket = () => _bucket || config().bucket;
