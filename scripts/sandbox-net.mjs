// Test-harness helper for sandboxes that allow only HTTPS out through an HTTP CONNECT proxy
// (no UDP, and Chromium will not tunnel TURN through the proxy by itself).
//
// It intercepts the SDK's `GET …/transport/webrtc/ice_servers` response and, for each Reactor
// TURN host, starts a local TCP forwarder that reaches Reactor TURN through the proxy with
// CONNECT and opens a certificate-verified TLS session to `host:443` (Reactor's `turns:` endpoint).
// The browser is then pointed at `turn:127.0.0.1:<port>?transport=tcp` with the same
// short-lived credentials, so media flows browser → local forwarder → proxy → Reactor TURN.
//
// Nothing here ships in the app; on a normal network the SDK connects directly.
import net from "node:net";
import tls from "node:tls";

const proxyUrl = process.env.HTTPS_PROXY || process.env.https_proxy;
const forwarders = new Map(); // "host:port" → Promise<localPort>

function viaProxy(host, port) {
  const { hostname, port: pport } = new URL(proxyUrl);
  return new Promise((resolve, reject) => {
    const sock = net.connect(Number(pport), hostname);
    let buf = Buffer.alloc(0);
    const onData = (d) => {
      buf = Buffer.concat([buf, d]);
      const end = buf.indexOf("\r\n\r\n");
      if (end < 0) return;
      sock.off("data", onData);
      const head = buf.subarray(0, end).toString();
      if (!/^HTTP\/1\.[01] 200/.test(head)) {
        sock.destroy();
        return reject(new Error(`proxy refused CONNECT ${host}:${port}: ${head.split("\r\n")[0]}`));
      }
      resolve({ sock, rest: buf.subarray(end + 4) });
    };
    sock.on("data", onData);
    sock.on("error", reject);
    sock.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\n\r\n`);
  });
}

function forwarder(host, port) {
  const key = `${host}:${port}`;
  if (!forwarders.has(key)) {
    forwarders.set(
      key,
      new Promise((resolve) => {
        const server = net.createServer(async (client) => {
          console.log(`[turn-relay] browser connected for ${key}`);
          client.pause();
          try {
            const tunnel = await viaProxy(host, port);
            // TURN-over-TLS is TURN-over-TCP inside TLS: terminate TLS here (verifying the
            // server certificate for `host`) and hand the browser the plain TURN/TCP stream.
            const sock = tls.connect({ socket: tunnel.sock, servername: host });
            await new Promise((ok, fail) => {
              sock.once("secureConnect", ok);
              sock.once("error", fail);
            });
            let up = 0, down = 0;
            client.on("data", (d) => (up += d.length));
            sock.on("data", (d) => (down += d.length));
            sock.on("close", () => console.log(`[turn-relay] ${key} closed: ${up}B up, ${down}B down`));
            client.pipe(sock);
            sock.pipe(client);
            client.resume();
            const close = () => {
              client.destroy();
              sock.destroy();
            };
            client.on("error", close);
            sock.on("error", close);
            client.on("close", close);
            sock.on("close", close);
          } catch (e) {
            console.log("[turn-relay]", e.message);
            client.destroy();
          }
        });
        server.unref();
        server.listen(0, "127.0.0.1", () => resolve(server.address().port));
      }),
    );
  }
  return forwarders.get(key);
}

/** Route Reactor TURN through local forwarders for this page (no-op without a proxy). */
export async function installTurnRelay(page) {
  if (!proxyUrl) return;
  await page.route(/\/transport\/webrtc\/ice_servers/, async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    for (const server of body.ice_servers ?? []) {
      const uris = server.uris ?? server.urls ?? [];
      const host = uris
        .map((u) => /^turns?:([^:?]+)/.exec(u)?.[1])
        .find(Boolean);
      if (!host) continue;
      const local = await forwarder(host, 443);
      const rewritten = [`turn:127.0.0.1:${local}?transport=tcp`];
      if (server.uris) server.uris = rewritten;
      else server.urls = rewritten;
      console.log(`[turn-relay] ${host} → 127.0.0.1:${local}`);
    }
    await route.fulfill({ response: res, json: body });
  });
}
