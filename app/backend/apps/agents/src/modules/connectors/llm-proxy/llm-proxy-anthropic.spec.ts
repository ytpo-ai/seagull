import { anthropicToChatRequest, chatResultToAnthropic } from './llm-proxy.service';
import type { ProxyChatResult } from '../../proxy';

describe('anthropicToChatRequest', () => {
  it('maps system, text, tool_use, and tool_result into internal chat messages', () => {
    const chat = anthropicToChatRequest({
      model: 'claude-test',
      system: 'You are a helpful assistant.',
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'hello' }] },
        { role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_1', name: 'search', input: { q: 'x' } }] },
        { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'result' }] },
      ],
      max_tokens: 100,
      stop_sequences: ['END'],
      tools: [{ name: 'search', description: 's', input_schema: { type: 'object' } }],
    });

    expect(chat.model).toBe('claude-test');
    expect(chat.max_tokens).toBe(100);
    expect(chat.stop).toEqual(['END']);
    expect(chat.messages[0]).toEqual({ role: 'system', content: 'You are a helpful assistant.' });
    expect(chat.messages[1]).toEqual({ role: 'user', content: 'hello' });
    expect(chat.messages[2]).toEqual({
      role: 'assistant',
      content: null,
      tool_calls: [{ id: 'toolu_1', type: 'function', function: { name: 'search', arguments: '{"q":"x"}' } }],
    });
    expect(chat.messages[3]).toEqual({ role: 'tool', tool_call_id: 'toolu_1', content: 'result' });
    expect(chat.tools).toEqual([
      { type: 'function', function: { name: 'search', description: 's', parameters: { type: 'object' } } },
    ]);
  });

  it('omits empty system and passes through temperature', () => {
    const chat = anthropicToChatRequest({ messages: [{ role: 'user', content: 'hi' }], temperature: 0.5 });

    expect(chat.messages[0]).toEqual({ role: 'user', content: 'hi' });
    expect(chat.temperature).toBe(0.5);
  });
});

describe('chatResultToAnthropic', () => {
  it('maps text and tool calls into Anthropic content blocks with stop_reason', () => {
    const result: ProxyChatResult = {
      content: 'done',
      toolCalls: [{ id: 'toolu_1', name: 'search', arguments: '{"q":"x"}' }],
      finishReason: 'tool_calls',
      model: 'claude-test',
    };
    const resp = chatResultToAnthropic(result, 'claude-test', { input_tokens: 10, output_tokens: 5 });

    expect(resp.type).toBe('message');
    expect(resp.role).toBe('assistant');
    expect(resp.content[0]).toEqual({ type: 'text', text: 'done' });
    expect(resp.content[1]).toEqual({ type: 'tool_use', id: 'toolu_1', name: 'search', input: { q: 'x' } });
    expect(resp.stop_reason).toBe('tool_use');
    expect(resp.usage).toEqual({ input_tokens: 10, output_tokens: 5 });
  });

  it('maps length to max_tokens and empty content to no text block', () => {
    const result: ProxyChatResult = { content: '', finishReason: 'length', model: 'm' };
    const resp = chatResultToAnthropic(result, 'm');

    expect(resp.content).toEqual([]);
    expect(resp.stop_reason).toBe('max_tokens');
  });
});
