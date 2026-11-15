import { fetch as undiciFetch } from 'undici';
import { getProxyDispatcher } from '@libs/infra';

const IMAGE_FETCH_MAX_BYTES = 20 * 1024 * 1024; // 20 MB guard
const IMAGE_FETCH_TIMEOUT_MS = 30_000;

/**
 * 下载远程图片并转为 base64 data URL
 *
 * 安全措施：
 * - 仅下载远程 HTTP(S) URL（本地 data: URL 直接返回）
 * - 大小限制 20MB
 * - 超时 30s
 * - 校验 Content-Type 是否为图片
 *
 * @param imageUrl 远程图片 URL 或 data: URL
 * @returns data: URL 格式的图片数据
 */
export async function inlineRemoteImage(imageUrl: string): Promise<string> {
  // data: URL 直接返回
  if (imageUrl.startsWith('data:')) {
    return imageUrl;
  }

  // 仅允许 http/https
  const url = imageUrl.trim();
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    throw new Error(`Unsupported image URL protocol: ${url.substring(0, 20)}...`);
  }

  const dispatcher = getProxyDispatcher();

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), IMAGE_FETCH_TIMEOUT_MS);

  try {
    const response = await undiciFetch(url, {
      signal: controller.signal,
      dispatcher,
      headers: { Accept: 'image/*' },
    });

    if (!response.ok) {
      throw new Error(`Failed to download image: ${response.status} ${response.statusText}`);
    }

    // 校验 Content-Type
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.startsWith('image/')) {
      throw new Error(`Unexpected Content-Type for image: ${contentType}`);
    }

    const body = response.body;
    if (!body) {
      throw new Error('Empty response body');
    }

    // 手动读取并限制大小
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    for await (const chunk of body) {
      const buf = Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > IMAGE_FETCH_MAX_BYTES) {
        throw new Error(`Image too large: exceeds ${IMAGE_FETCH_MAX_BYTES} bytes`);
      }
      chunks.push(buf);
    }

    const base64Data = Buffer.concat(chunks).toString('base64');
    return `data:${contentType};base64,${base64Data}`;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * 预处理消息中的远程图片 URL，全部内联为 base64 data URL
 *
 * @param messages OpenAI 格式的消息数组
 * @returns 处理后的消息数组
 */
export async function inlineRemoteImages(
  messages: Array<{
    role: string;
    content: string | Array<{ type: string; [key: string]: unknown }> | null;
    [key: string]: unknown;
  }>,
): Promise<
  Array<{
    role: string;
    content: string | Array<{ type: string; [key: string]: unknown }> | null;
    [key: string]: unknown;
  }>
> {
  const result = await Promise.all(
    messages.map(async (msg) => {
      if (typeof msg.content === 'string') {
        return msg;
      }

      if (!Array.isArray(msg.content)) {
        return msg;
      }

      const processedContent = await Promise.all(
        msg.content.map(async (part) => {
          if (part.type === 'image_url') {
            const imgPart = part as { type: 'image_url'; image_url?: { url: string }; imageUrl?: { url: string } };
            const url = imgPart.image_url?.url || imgPart.imageUrl?.url || '';

            if (url && !url.startsWith('data:')) {
              try {
                const inlined = await inlineRemoteImage(url);
                return {
                  type: 'image_url',
                  image_url: { url: inlined },
                };
              } catch (err) {
                // 下载失败时保持原始 URL（上游 API 可能支持远程 URL）
                console.warn(`[ProxyService] Failed to inline image from ${url}: ${err.message}`);
                return part;
              }
            }
          }
          return part;
        }),
      );

      return { ...msg, content: processedContent };
    }),
  );

  return result;
}