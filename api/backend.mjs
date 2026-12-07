// A Vercel reescreve as chamadas de API para esta função e passa o caminho original.
const { handleRequest } = await import('../server.mjs');

export default function backend(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const route = url.searchParams.get('__fluxRoute');
  if (route) {
    url.pathname = '/api/' + route;
    url.searchParams.delete('__fluxRoute');
    req.url = url.pathname + url.search;
  }
  return handleRequest(req, res);
}
