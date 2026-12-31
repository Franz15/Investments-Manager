import api from './api';

/**
 * SSE de /conga/events leído con fetch: EventSource no permite mandar el token
 * en la cabecera y no queremos ponerlo en la URL. Reconecta solo.
 */
export const openCongaStream = (onEvent, onLink) => {
  const abort = new AbortController();
  let retry;

  const connect = async () => {
    try {
      const res = await fetch(`${api.defaults.baseURL}/conga/events`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` },
        signal: abort.signal,
      });
      if (res.status === 401 || res.status === 403) {
        onLink(false);
        // Con la sesión caducada, el interceptor de api lleva al login
        return api.get('/users/me').catch(() => {});
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      onLink(true);
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop();
        for (const block of blocks) {
          const event = block.match(/^event: (.*)$/m)?.[1];
          const data = block.match(/^data: (.*)$/m)?.[1];
          if (event && data) onEvent(event, JSON.parse(data));
        }
      }
    } catch {
      // corte de red: se reintenta abajo
    }
    if (abort.signal.aborted) return;
    onLink(false);
    retry = setTimeout(connect, 3000);
  };

  connect();
  return () => {
    abort.abort();
    clearTimeout(retry);
  };
};
