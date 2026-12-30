// API da Escala do Departamento Infantil · Peniel Kids
// Guarda todo o estado em Netlify Blobs (armazenamento permanente e gratuito).
// GET  /api/escala          -> estado completo
// POST /api/escala {ops,log,autor,aparelho} -> aplica as operações e devolve o estado novo
import { getStore } from "@netlify/blobs";
import { estadoVazio, aplicarOp, txt } from "../../public/regras.js";

const CHAVE = "estado";

const json = (corpo, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export default async (req) => {
  const store = getStore({ name: "escala-infantil", consistency: "strong" });

  if (req.method === "GET") {
    const url = new URL(req.url);
    if (url.searchParams.has("backups")) {
      const { blobs } = await store.list({ prefix: "backup/" });
      return json({ backups: blobs.map((b) => b.key.slice(7)).sort().reverse().slice(0, 60) });
    }
    const estado = (await store.get(CHAVE, { type: "json" })) || estadoVazio();
    return json(estado);
  }

  if (req.method !== "POST") return json({ erro: "método não permitido" }, 405);

  let corpo;
  try {
    corpo = await req.json();
  } catch {
    return json({ erro: "JSON inválido" }, 400);
  }
  // Restaurar uma cópia de segurança diária
  if (corpo.restaurar) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(corpo.restaurar)) return json({ erro: "data inválida" }, 400);
    const copia = await store.get(`backup/${corpo.restaurar}`, { type: "json" });
    if (!copia) return json({ erro: "cópia não encontrada" }, 404);
    const atual = (await store.get(CHAVE, { type: "json" })) || estadoVazio();
    copia.v = (atual.v || 0) + 1;
    copia.atualizadoEm = Date.now();
    copia.historico = [{
      acao: "Cópia restaurada",
      detalhe: `Dados voltaram para o dia ${corpo.restaurar.split("-").reverse().join("/")}`,
      autor: txt(corpo.autor, 40) || "Alguém",
      aparelho: txt(corpo.aparelho, 40),
      ts: Date.now(),
    }, ...(atual.historico || [])].slice(0, 300);
    await store.setJSON(CHAVE, copia);
    return json(copia);
  }

  const ops = Array.isArray(corpo.ops) ? corpo.ops.slice(0, 400) : [];
  if (!ops.length) return json({ erro: "nenhuma alteração" }, 400);

  for (let tentativa = 0; tentativa < 6; tentativa++) {
    let atual = await store.getWithMetadata(CHAVE, { type: "json" });
    if (atual && !atual.etag) {
      // Alguns ambientes não devolvem a etag na leitura: pega pela listagem (antes de reler os dados)
      const { blobs } = await store.list({ prefix: CHAVE });
      const etag = blobs.find((b) => b.key === CHAVE)?.etag;
      atual = { data: await store.get(CHAVE, { type: "json" }), etag };
    }
    const estado = atual?.data || estadoVazio();
    const antes = JSON.stringify(estado);

    try {
      for (const op of ops) aplicarOp(estado, op);
    } catch (err) {
      return json({ erro: err.message }, 400);
    }

    if (corpo.log && corpo.log.acao) {
      estado.historico.unshift({
        acao: txt(corpo.log.acao, 60),
        detalhe: txt(corpo.log.detalhe, 200),
        autor: txt(corpo.autor, 40) || "Alguém",
        aparelho: txt(corpo.aparelho, 40),
        ts: Date.now(),
      });
      estado.historico = estado.historico.slice(0, 300);
    }
    estado.v = (estado.v || 0) + 1;
    estado.atualizadoEm = Date.now();

    const opcoes = atual?.etag ? { onlyIfMatch: atual.etag } : atual?.data ? {} : { onlyIfNew: true };
    const r = await store.setJSON(CHAVE, estado, opcoes);

    if (r.modified) {
      // Uma cópia de segurança por dia (o estado como estava antes da primeira alteração do dia)
      const dia = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
      if (atual?.data) {
        await store.set(`backup/${dia}`, antes, { onlyIfNew: true }).catch(() => {});
      }
      return json(estado);
    }
    await new Promise((ok) => setTimeout(ok, 60 + Math.random() * 140));
  }
  return json({ erro: "Muitas pessoas salvando ao mesmo tempo. Tente de novo." }, 409);
};

export const config = { path: "/api/escala" };
