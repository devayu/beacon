import { lookup } from "node:dns/promises";
import http from "node:http";
import net from "node:net";
import { once } from "node:events";
import ipaddr from "ipaddr.js";

// Any loaded page can initiate additional requests. Validate each destination
// here and dial the checked address, including on redirects and TLS tunnels.
export async function publicAddress(url: URL) {
  if (
    url.username ||
    url.password ||
    url.port ||
    !["http:", "https:"].includes(url.protocol)
  ) {
    throw new Error("Expected a public HTTP(S) destination");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = await lookup(host, { all: true, order: "ipv4first" });
  const first = addresses[0];
  if (
    !first ||
    addresses.some(({ address }) => {
      const ip = ipaddr.parse(address);
      return (
        ip.range() !== "unicast" ||
        (ip.kind() === "ipv6" && !ip.match(ipaddr.IPv6.parse("2000::"), 3))
      );
    })
  )
    throw new Error("Private network destination");
  return first.address;
}

export async function startPublicProxy() {
  const proxy = http.createServer(async (req, res) => {
    const reject = () => {
      if (!res.headersSent) res.writeHead(403);
      res.end();
    };
    try {
      const dest = new URL(req.url ?? "");
      if (dest.protocol !== "http:") return reject();
      const address = await publicAddress(dest);
      if (res.destroyed) return;
      const headers: http.OutgoingHttpHeaders = { ...req.headers, host: dest.host };
      delete headers["proxy-authorization"];
      delete headers["proxy-connection"];
      const upstream = http.request(
        {
          host: address,
          port: 80,
          path: dest.pathname + dest.search,
          method: req.method,
          headers,
          agent: false,
        },
        (reply) => {
          res.writeHead(reply.statusCode ?? 502, reply.headers);
          reply.on("error", () => res.destroy()).pipe(res);
        },
      );
      upstream.setTimeout(60000, () => upstream.destroy());
      res.on("close", () => upstream.destroy());
      upstream.on("error", reject);
      req.pipe(upstream);
    } catch {
      reject();
    }
  });
  proxy.on("connect", async (req, client, head) => {
    client.on("error", () => client.destroy());
    try {
      const dest = new URL("https://" + req.url);
      const host = await publicAddress(dest);
      if (client.destroyed) return;
      const upstream = net.connect({ host, port: 443 }, () => {
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head.length) upstream.write(head);
        upstream.pipe(client).pipe(upstream);
      });
      upstream.setTimeout(60000, () => upstream.destroy());
      upstream.on("error", () => client.destroy());
      upstream.on("close", () => client.destroy());
      client.on("close", () => upstream.destroy());
    } catch {
      client.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    }
  });
  proxy.listen(0, "127.0.0.1");
  await once(proxy, "listening");
  const address = proxy.address() as net.AddressInfo;
  return {
    server: "http://127.0.0.1:" + address.port,
    close: () => proxy.close(),
  };
}
