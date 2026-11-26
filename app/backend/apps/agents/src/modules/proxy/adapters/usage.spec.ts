import { AnthropicAdapter } from './anthropic.adapter';
import { OpenAICompatibleAdapter } from './openai-compatible.adapter';
import { pickCachedTokens } from './usage.util';

/** 把 SSE 行喂给转换器，收集输出的 data 行。 */
function runStream(adapter: { createStreamTransformer: () => { transform(line: string): string | null } }, lines: string[]): string[] {
  const transformer = adapter.createStreamTransformer();
  return lines.map((line) => transformer.transform(line)).filter((line): line is string => line !== null);
}

describe('usage.util.pickCachedTokens', () => {
  it('reads OpenAI, DeepSeek, Anthropic and Gemini cache fields', () => {
    expect(pickCachedTokens({ prompt_tokens_details: { cached_tokens: 128 } })).toBe(128);
    expect(pickCachedTokens({ prompt_cache_hit_tokens: 128 })).toBe(128);
    expect(pickCachedTokens({ cache_read_input_tokens: 128 })).toBe(128);
    expect(pickCachedTokens({ cachedContentTokenCount: 128 })).toBe(128);
  });

  it('treats a zero or absent count as no cache detail', () => {
    expect(pickCachedTokens({ prompt_tokens_details: { cached_tokens: 0 } })).toBeUndefined();
    expect(pickCachedTokens({})).toBeUndefined();
    expect(pickCachedTokens(undefined)).toBeUndefined();
  });
});

describe('OpenAICompatibleAdapter cache usage', () => {
  it('keeps DeepSeek prompt_cache_hit_tokens on the response usage', () => {
    const adapter = new OpenAICompatibleAdapter();
    const resp = adapter.parseResponse(
      JSON.stringify({
        id: 'c1',
        model: 'deepseek-flash',
        choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }],
        usage: {
          prompt_tokens: 1000,
          completion_tokens: 5,
          total_tokens: 1005,
          prompt_tokens_details: { cached_tokens: 896 },
          prompt_cache_hit_tokens: 896,
          prompt_cache_miss_tokens: 104,
        },
      }),
      'deepseek-flash',
    );

    expect(resp.usage).toEqual({
      prompt_tokens: 1000,
      completion_tokens: 5,
      total_tokens: 1005,
      cached_tokens: 896,
    });
  });

  it('passes the usage frame through the stream transformer', () => {
    const lines = runStream(new OpenAICompatibleAdapter(), [
      'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":null}]}',
      'data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":1,"total_tokens":11,"prompt_tokens_details":{"cached_tokens":8}}}',
    ]);

    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[1].slice('data: '.length)).usage.prompt_tokens_details.cached_tokens).toBe(8);
  });
});

describe('AnthropicAdapter cache usage', () => {
  it('converts input_tokens plus cache buckets into aggregate prompt tokens', () => {
    const adapter = new AnthropicAdapter();
    const resp = adapter.parseResponse(
      JSON.stringify({
        id: 'msg_1',
        model: 'claude',
        content: [{ type: 'text', text: 'ok' }],
        stop_reason: 'end_turn',
        usage: {
          input_tokens: 104,
          output_tokens: 5,
          cache_read_input_tokens: 896,
          cache_creation_input_tokens: 12,
        },
      }),
      'claude',
    );

    expect(resp.usage).toEqual({
      prompt_tokens: 1012,
      completion_tokens: 5,
      total_tokens: 1017,
      cached_tokens: 896,
      cache_creation_tokens: 12,
    });
  });

  it('carries cache reads through the streamed usage frame', () => {
    const lines = runStream(new AnthropicAdapter(), [
      'event: message_start',
      'data: {"type":"message_start","message":{"usage":{"input_tokens":104,"cache_read_input_tokens":896,"cache_creation_input_tokens":12}}}',
      'event: message_delta',
      'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":5}}',
      'event: message_stop',
      'data: {"type":"message_stop"}',
    ]);

    const usageLine = lines.at(-1);
    expect(usageLine).toBeDefined();
    const usage = JSON.parse(String(usageLine).slice('data: '.length)).usage;
    expect(usage).toMatchObject({
      prompt_tokens: 1012,
      completion_tokens: 5,
      total_tokens: 1017,
      prompt_tokens_details: { cached_tokens: 896 },
      cache_creation_tokens: 12,
    });
  });
});
