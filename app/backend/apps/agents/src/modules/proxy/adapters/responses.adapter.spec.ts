import { ResponsesAdapter } from './responses.adapter';

describe('ResponsesAdapter.buildRequest', () => {
  it('translates internal chat into Responses input items (tool round-trip)', () => {
    const adapter = new ResponsesAdapter();
    const req = adapter.buildRequest({
      baseUrl: 'https://api.openai.com/v1/',
      apiKey: 'k',
      modelId: 'gpt-5',
      stream: false,
      body: {
        model: 'gpt-5',
        messages: [
          { role: 'system', content: 'sys' },
          { role: 'user', content: 'hi' },
          {
            role: 'assistant',
            content: null,
            tool_calls: [{ id: 'c1', type: 'function', function: { name: 'search', arguments: '{"q":"x"}' } }],
          },
          { role: 'tool', tool_call_id: 'c1', content: 'result' },
        ],
        max_tokens: 100,
      } as never,
    });

    expect(req.url).toBe('https://api.openai.com/v1/responses');
    expect(req.headers.Authorization).toBe('Bearer k');
    const body = JSON.parse(req.body);
    expect(body.model).toBe('gpt-5');
    expect(body.instructions).toBe('sys');
    expect(body.max_output_tokens).toBe(100);
    expect(body.input).toEqual([
      { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hi' }] },
      { type: 'function_call', call_id: 'c1', name: 'search', arguments: '{"q":"x"}' },
      { type: 'function_call_output', call_id: 'c1', output: 'result' },
    ]);
  });
});

describe('ResponsesAdapter.parseResponse', () => {
  it('maps Responses output into ChatResponse with tool_calls', () => {
    const adapter = new ResponsesAdapter();
    const resp = adapter.parseResponse(
      JSON.stringify({
        id: 'resp_1',
        model: 'gpt-5',
        output: [
          { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'done' }] },
          { type: 'function_call', call_id: 'c1', name: 'search', arguments: '{"q":"x"}' },
        ],
        usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
      }),
      'gpt-5',
    );

    expect(resp.choices[0].message.content).toBe('done');
    expect(resp.choices[0].message.tool_calls).toEqual([
      { id: 'c1', type: 'function', function: { name: 'search', arguments: '{"q":"x"}' } },
    ]);
    expect(resp.choices[0].finish_reason).toBe('tool_calls');
    expect(resp.usage).toEqual({ prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 });
  });
});
