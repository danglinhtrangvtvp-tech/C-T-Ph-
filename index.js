// Cổng vào của game: tạo phòng, chuyển kết nối tới đúng phòng, còn lại trả về giao diện.
import { GameRoom } from "./room.js";

export { GameRoom };

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // bỏ O/0, I/1 cho đỡ nhầm

function makeCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/new") {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
      for (let i = 0; i < 5; i++) {
        const code = makeCode();
        const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        const res = await stub.fetch(`https://room/create?code=${code}`, { method: "POST" });
        if (res.ok) return Response.json({ code });
      }
      return Response.json({ error: "Không tạo được phòng, thử lại sau." }, { status: 500 });
    }

    const m = url.pathname.match(/^\/ws\/([A-Z0-9]{6})$/);
    if (m) {
      const stub = env.ROOMS.get(env.ROOMS.idFromName(m[1]));
      return stub.fetch(request);
    }

    return env.ASSETS.fetch(request);
  },
};
