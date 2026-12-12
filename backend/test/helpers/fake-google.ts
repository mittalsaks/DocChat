// Stand-in for Google's OAuth endpoints: /auth (consent screen), /token, /userinfo.
import http from "http";
import type { AddressInfo } from "net";

export class FakeGoogle {
  profile: any = { sub: "g-1", email: "g@test.com", email_verified: true, name: "Gee Tester", picture: "https://example.test/a.png" };
  url = "";
  private server!: http.Server;
  private codes = new Set<string>();
  async start() {
    this.server = http.createServer((req, res) => {
      const u = new URL(req.url!, "http://x");
      if (u.pathname === "/auth") {                         // "user clicks Allow": bounce back with a code
        const code = "code-" + Math.random().toString(36).slice(2); this.codes.add(code);
        const back = new URL(u.searchParams.get("redirect_uri")!); back.searchParams.set("code", code); back.searchParams.set("state", u.searchParams.get("state")!);
        res.writeHead(302, { Location: back.toString() }); return res.end();
      }
      let body = ""; req.on("data", c => body += c);
      req.on("end", () => {
        res.setHeader("Content-Type", "application/json");
        if (u.pathname === "/token") {
          const p = new URLSearchParams(body);
          if (p.get("client_secret") !== "test-secret" || !this.codes.delete(p.get("code")!)) { res.statusCode = 400; return res.end("{}"); }
          return res.end(JSON.stringify({ access_token: "at-ok" }));
        }
        if (u.pathname === "/userinfo") {
          if (req.headers.authorization !== "Bearer at-ok") { res.statusCode = 401; return res.end("{}"); }
          return res.end(JSON.stringify(this.profile));
        }
        res.statusCode = 404; res.end("{}");
      });
    });
    await new Promise<void>(r => this.server.listen(0, "127.0.0.1", r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }
  stop() { this.server.close(); }
}
