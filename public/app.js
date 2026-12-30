// Escala do Departamento Infantil · Peniel Kids
// Tudo o que é alterado é enviado ao servidor e aparece para qualquer pessoa com o link.
import { CLASSES, CARGOS, TEXTOS_PADRAO, estadoVazio, diasDoMes, aplicarOp } from "./regras.js";

const API = "/api/escala";
const MESES = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const DIAS = ["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"];
const CLASSE = Object.fromEntries(CLASSES.map((c) => [c.id, c]));

// ---------- Utilidades ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ls = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const clonar = (o) => JSON.parse(JSON.stringify(o));
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const soDigitos = (s) => String(s || "").replace(/\D/g, "");
const foneInt = (s) => { let d = soDigitos(s); if (d.length === 10 || d.length === 11) d = "55" + d; return d; };
function foneBonito(s) {
  const d = soDigitos(s).replace(/^55(?=\d{10,11}$)/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return s || "";
}
const mesHoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const somarMes = (m, k) => { const [a, n] = m.split("-").map(Number); const d = new Date(a, n - 1 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const mesNome = (m) => MESES[Number(m.slice(5)) - 1];
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const diaSemana = (iso) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))).getDay();
function aparelho() {
  const ua = navigator.userAgent;
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? "Celular Android" : "Tablet Android";
  if (/Macintosh/i.test(ua)) return "Mac";
  if (/Windows/i.test(ua)) return "Computador Windows";
  return "Computador";
}
function quando(ts) {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return "agora há pouco";
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  const d = new Date(ts), hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === new Date().toDateString()) return `hoje às ${hora}`;
  return `${d.toLocaleDateString("pt-BR")} às ${hora}`;
}
let toastTimer;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 3600);
}
function abrir(sel) { const d = $(sel); if (!d.open) d.showModal(); return d; }
document.addEventListener("click", (e) => { const b = e.target.closest("[data-fechar]"); if (b) b.closest("dialog").close(); });

// ---------- Estado e sincronização ----------
let demo = false; // prévia sem servidor: as alterações ficam só neste aparelho
let servidor = ls.get("kids_estado") || estadoVazio();
let pendentes = ls.get("kids_pendentes", []);
let E = clonar(servidor);
let mes = mesHoje();
let aba = ls.get("kids_aba", "escala");
let online = null, enviando = false, falhas = 0;

function recalcular() {
  E = clonar(servidor);
  for (const p of pendentes) for (const op of p.ops) { try { aplicarOp(E, op); } catch {} }
}
function salvarLocal() {
  if (demo) { ls.set("kids_demo", servidor); return; }
  ls.set("kids_estado", servidor); ls.set("kids_pendentes", pendentes);
}
function mostrarStatus() {
  const el = $("#status");
  let cls = "status", t = "Conectando…";
  if (demo) { cls += " demo"; t = "Prévia · salvo só neste aparelho"; }
  else if (pendentes.length && online !== false) { cls += " salvando"; t = "Salvando…"; }
  else if (online === false && pendentes.length) { cls += " erro"; t = "Sem internet · não salvo"; }
  else if (online === false) { cls += " erro"; t = "Sem conexão"; }
  else if (online) { cls += " ok"; t = "Salvo para todos"; }
  el.className = cls; el.firstElementChild.textContent = t;
  el.title = servidor.atualizadoEm ? `Última alteração: ${quando(servidor.atualizadoEm)}` : "";
}

let primeiraEdicao = true;
function enviar(ops, log) {
  if (!ops.length) return;
  if (demo) {
    for (const op of ops) { try { aplicarOp(servidor, op); } catch (err) { toast(err.message); return; } }
    if (log) servidor.historico.unshift({ ...log, autor: ls.get("kids_autor", "") || "Alguém", aparelho: aparelho(), ts: Date.now() });
    servidor.v++; servidor.atualizadoEm = Date.now();
    recalcular(); salvarLocal(); render(); mostrarStatus();
    return;
  }
  pendentes.push({ ops, log });
  recalcular(); salvarLocal(); render(); mostrarStatus(); descarregar();
  if (primeiraEdicao && !ls.get("kids_autor") && !ls.get("kids_autor_pulou")) { primeiraEdicao = false; setTimeout(() => abrir("#dlgAutor"), 400); }
}
async function descarregar() {
  if (demo || enviando || !pendentes.length) return;
  enviando = true;
  const lote = pendentes.slice();
  const logs = lote.map((p) => p.log).filter(Boolean);
  const log = logs.length === 1 ? logs[0] : logs.length ? { acao: logs[0].acao, detalhe: logs.map((l) => l.detalhe).join(" · ").slice(0, 200) } : null;
  try {
    const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ ops: lote.flatMap((p) => p.ops), log, autor: ls.get("kids_autor", ""), aparelho: aparelho() }) });
    if (r.status === 400) {
      const erro = await r.json().catch(() => ({}));
      pendentes.splice(0, lote.length);
      toast("Não foi possível salvar: " + (erro.erro || "dados inválidos"));
    } else if (!r.ok) throw new Error("HTTP " + r.status);
    else { servidor = await r.json(); pendentes.splice(0, lote.length); }
    online = true; falhas = 0;
    recalcular(); salvarLocal(); render();
  } catch {
    online = false; falhas++;
    setTimeout(descarregar, Math.min(30000, 2000 * 2 ** Math.min(falhas, 4)));
  } finally {
    enviando = false; mostrarStatus();
    if (online && pendentes.length) descarregar();
  }
}
async function buscar(primeira = false) {
  if (demo || enviando || document.visibilityState === "hidden") return;
  try {
    const r = await fetch(API, { cache: "no-store" });
    const json = (r.headers.get("content-type") || "").includes("json");
    if (!r.ok || !json) {
      if (primeira && (r.status === 404 || !json)) { entrarDemo(); return; }
      throw new Error();
    }
    const novo = await r.json();
    online = true;
    if (!enviando && (novo.v || 0) !== (servidor.v || 0)) { servidor = novo; recalcular(); salvarLocal(); renderSeguro(); }
    if (pendentes.length) descarregar();
  } catch {
    if (primeira && !/netlify\.app$|^localhost$/.test(location.hostname)) { entrarDemo(); return; }
    online = false;
  }
  mostrarStatus();
}
// Não redesenha enquanto alguém escolhe um nome ou está com uma janela aberta
let adiado = false;
function renderSeguro() {
  const a = document.activeElement;
  if ((a && /^(SELECT|INPUT|TEXTAREA)$/.test(a.tagName)) || $("dialog[open]")) { adiado = true; return; }
  render();
}
document.addEventListener("focusout", () => setTimeout(() => { if (adiado) { adiado = false; renderSeguro(); } }, 50));
document.addEventListener("close", () => { if (adiado) { adiado = false; renderSeguro(); } }, true);

// ---------- Prévia (sem servidor) com a escala de dezembro de exemplo ----------
function entrarDemo() {
  demo = true; pendentes = [];
  servidor = ls.get("kids_demo") || exemploDezembro();
  if (!ls.get("kids_demo")) mes = "2026-12";
  recalcular(); salvarLocal(); render(); mostrarStatus();
}
function exemploDezembro() {
  const e = estadoVazio();
  const tias = [
    ["sofia", "Sofia", ["c14"]], ["kayllane", "Kayllane", ["c14"]], ["ianka", "Ianka", ["c14"]], ["yasminr", "Yasmim Ramalho", ["c14"]],
    ["aline", "Aline", ["c510"]], ["tatiana", "Tatiana", ["c510"]], ["renata", "Renata", ["c510"]], ["yasminf", "Yasmim Freire", ["c510"]],
    ["cristiana", "Cristiana", ["c510"]], ["paloma", "Paloma", ["c510"]], ["luana", "Luana", ["c510"]], ["carliete", "Carliete", ["c510"]],
  ];
  e.membros = tias.map(([id, nome, classes]) => ({ id, nome, classes, whatsapp: "", obs: "" }));
  const m = "2026-12";
  e.escala[m] = {
    "2026-12-01": { c510: "aline" },
    "2026-12-06": { c14: "sofia", c510: "tatiana" },
    "2026-12-08": { c510: "renata" },
    "2026-12-13": { c14: "kayllane", c510: "yasminf" },
    "2026-12-15": { c510: "cristiana", "c510.aux": "tatiana" },
    "2026-12-20": { c14: "ianka", c510: "paloma" },
    "2026-12-22": { c510: "luana" },
    "2026-12-27": { c14: "yasminr", c510: "carliete" },
    "2026-12-29": { c510: "paloma" },
  };
  e.historico = [{ acao: "Prévia criada", detalhe: "Escala de dezembro copiada do modelo enviado", autor: "Claude", aparelho: "", ts: Date.now() }];
  e.v = 1; e.atualizadoEm = Date.now();
  return e;
}

// ---------- Cultos do mês ----------
function cultosDoMes(m = mes, incluirOcultos = false) {
  const [a, n] = m.split("-").map(Number);
  const cfg = diasDoMes(E, m);
  const ocultos = new Set(E.ocultos[m] || []);
  const lista = [];
  for (let d = 1; d <= 31; d++) {
    const dt = new Date(a, n - 1, d);
    if (dt.getMonth() !== n - 1) break;
    const classes = cfg[dt.getDay()];
    if (!classes) continue;
    const data = `${m}-${String(d).padStart(2, "0")}`;
    lista.push({ id: data, data, dia: dt.getDay(), classes, oculto: ocultos.has(data) });
  }
  for (const x of E.extras[m] || []) lista.push({ id: x.id, data: x.data, dia: diaSemana(x.data), classes: x.classes, extra: x.nome, oculto: ocultos.has(x.id) });
  lista.sort((p, q) => p.data.localeCompare(q.data) || (p.extra ? 1 : 0) - (q.extra ? 1 : 0));
  return incluirOcultos ? lista : lista.filter((c) => !c.oculto);
}
const membro = (id) => E.membros.find((x) => x.id === id);
const nomeDe = (id) => membro(id)?.nome || "";
const indisponivel = (id, cultoId, m = mes) => (E.indisp[m]?.[id] || []).includes(cultoId);
const vagasDoCulto = (c) => E.escala[mes]?.[c.id] || {};
function contagem(m = mes) {
  const n = {};
  for (const c of cultosDoMes(m)) for (const [cargo, id] of Object.entries(E.escala[m]?.[c.id] || {})) {
    if (c.classes.includes(cargo.split(".")[0])) n[id] = (n[id] || 0) + 1;
  }
  return n;
}

// ---------- Desenho da página ----------
function render() {
  $("#mesNome").textContent = `${mesNome(mes)} ${mes.slice(0, 4)}`;
  $$("nav button").forEach((b) => b.setAttribute("aria-selected", b.dataset.aba === aba));
  const el = $("#conteudo");
  el.innerHTML = aba === "tias" ? htmlTias() : aba === "mais" ? htmlMais() : htmlEscala();
  if (aba === "mais") { renderLog(); if (!demo) carregarCopias(); }
}

function opcoesTia(classe, atual, culto) {
  const usadas = new Set(Object.entries(vagasDoCulto(culto)).filter(([, id]) => id !== atual).map(([, id]) => id));
  const lista = E.membros.filter((m) => m.classes.includes(classe) || m.id === atual).sort((a, b) => a.nome.localeCompare(b.nome));
  const outras = E.membros.filter((m) => !m.classes.includes(classe) && m.id !== atual).sort((a, b) => a.nome.localeCompare(b.nome));
  const op = (m) => {
    const obs = indisponivel(m.id, culto.id) ? " (não pode)" : usadas.has(m.id) ? " (já escalada)" : "";
    return `<option value="${h(m.id)}"${m.id === atual ? " selected" : ""}>${h(m.nome + obs)}</option>`;
  };
  return `<option value="">— escolher —</option>${lista.map(op).join("")}${outras.length ? `<optgroup label="Outras tias">${outras.map(op).join("")}</optgroup>` : ""}`;
}

function htmlEscala() {
  const cultos = cultosDoMes(mes, true);
  const cfg = diasDoMes(E, mes);
  const diasTxt = Object.keys(cfg).map(Number).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
    .map((d) => `${DIAS[d]} (${cfg[d].map((c) => CLASSE[c].curto).join(" e ")})`).join(" · ");
  const cont = contagem();
  const chips = E.membros.slice().sort((a, b) => (cont[b.id] || 0) - (cont[a.id] || 0) || a.nome.localeCompare(b.nome))
    .map((m) => `<span class="chip${cont[m.id] ? "" : " zero"}">${h(m.nome)} <b>${cont[m.id] || 0}</b></span>`).join("");
  let html = "";
  if (demo) html += `<div class="aviso"><b>Prévia para conferir.</b> Já está com a escala de dezembro do modelo. Pode mexer à vontade: nesta prévia as alterações ficam só neste aparelho. No site publicado, tudo fica salvo para todos.</div>`;
  if (!E.membros.length) html += `<div class="aviso">Comece cadastrando as tias na aba <b>Tias</b>.</div>`;
  html += `<div class="acoes">
    <button class="btn prim" data-acao="auto">✨ Preencher automático</button>
    <button class="btn azul" data-acao="exportar">🖼️ Imagem / PDF</button>
    <button class="btn" data-acao="dias">Cultos e classes</button>
    <button class="btn" data-acao="extra">+ Culto extra</button>
    <button class="btn" data-acao="limpar">Limpar mês</button>
  </div>
  <p class="resumo">Cultos: ${h(diasTxt)}</p>
  ${E.membros.length ? `<div class="contagem" title="Quantas vezes cada tia está escalada neste mês">${chips}</div>` : ""}`;
  if (!cultos.length) html += `<div class="vazio-estado">Nenhum culto neste mês. Use “Cultos e classes”.</div>`;
  for (const c of cultos) {
    const v = vagasDoCulto(c);
    const tipo = c.extra ? "extra" : c.dia === 0 ? "dom" : "";
    html += `<div class="culto ${tipo}${c.oculto ? " oculto" : ""}" data-culto="${h(c.id)}">
      <div class="cab"><span class="data">${ddmm(c.data)}</span><span class="dia">${c.extra ? `<b>${h(c.extra)}</b>` : ""}${DIAS[c.dia]}</span><span class="esp"></span>
      ${c.extra ? `<button class="icone" data-acao="rmextra" title="Remover culto extra" aria-label="Remover culto extra">🗑️</button>` : ""}
      <button class="icone" data-acao="ocultar" title="${c.oculto ? "Voltar a mostrar" : "Sem aula neste dia (tirar da escala)"}" aria-label="${c.oculto ? "Mostrar culto" : "Tirar culto da escala"}">${c.oculto ? "👁️" : "🚫"}</button></div>`;
    if (c.oculto) { html += `<div class="vaga"><span></span><span class="resumo" style="margin:0">Fora da escala (sem aula neste dia)</span></div></div>`; continue; }
    for (const cl of c.classes) {
      for (const cargo of [cl, `${cl}.aux`]) {
        const aux = cargo.endsWith(".aux");
        if (aux && !v[cargo] && !auxAberta.has(c.id + cargo)) continue;
        const id = v[cargo] || "";
        const alerta = id && indisponivel(id, c.id) ? "Ela marcou que não pode neste dia" : id && Object.entries(v).some(([k, x]) => x === id && k !== cargo) ? "Já está em outra vaga neste culto" : "";
        html += `<div class="vaga"><span class="rot ${cl}${aux ? " aux" : ""}">${aux ? "Auxiliar" : "Classe"}<br>${h(CLASSE[cl].curto)}</span>
          <div><div class="campo"><select class="${id ? "" : "vazio"}" data-cargo="${cargo}" aria-label="${h((aux ? "Auxiliar " : "Tia ") + CLASSE[cl].nome)} em ${ddmm(c.data)}">${opcoesTia(cl, id, c)}</select>
          ${aux ? `<button class="icone" data-acao="rmaux" data-cargo="${cargo}" aria-label="Tirar auxiliar">✕</button>` : ""}</div>
          ${alerta ? `<div class="alerta">${alerta}</div>` : ""}</div></div>`;
      }
      if (!v[`${cl}.aux`] && !auxAberta.has(c.id + cl + ".aux")) html += `<button class="addaux" data-acao="addaux" data-cargo="${cl}.aux">+ auxiliar na ${h(CLASSE[cl].curto)}</button>`;
    }
    html += `</div>`;
  }
  return html;
}
const auxAberta = new Set();

function htmlTias() {
  let html = `<div class="acoes"><button class="btn prim" data-acao="novatia">+ Nova tia</button></div>`;
  if (!E.membros.length) return html + `<div class="vazio-estado">Nenhuma tia cadastrada ainda.</div>`;
  const cont = contagem();
  for (const m of E.membros.slice().sort((a, b) => a.nome.localeCompare(b.nome))) {
    const ind = (E.indisp[mes]?.[m.id] || []).length;
    html += `<div class="tia" data-id="${h(m.id)}"><div class="nome">${h(m.nome)}
      <small>${m.classes.map((c) => `<span class="selo ${c}">${h(CLASSE[c].curto)}</span>`).join("") || "Sem classe marcada"}
      · ${cont[m.id] || 0}× em ${mesNome(mes).toLowerCase()}${ind ? ` · não pode ${ind} dia${ind > 1 ? "s" : ""}` : ""}${m.whatsapp ? ` · ${h(foneBonito(m.whatsapp))}` : ""}${m.obs ? ` · ${h(m.obs)}` : ""}</small></div>
      <button class="btn pequeno" data-acao="indisp">Não pode</button>
      <button class="btn pequeno" data-acao="editartia">Editar</button></div>`;
  }
  return html;
}

function htmlMais() {
  const t = { ...TEXTOS_PADRAO, ...(E.textos || {}) };
  const lid = [...E.lideranca, {}, {}].slice(0, Math.max(2, E.lideranca.length + 1)).slice(0, 4);
  return `
  <section class="bloco"><h3>Liderança</h3><p class="resumo">Aparece no rodapé da imagem e do PDF.</p>
    <form id="formLid">${lid.map((l, i) => `<div style="display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:8px;margin-bottom:8px">
      <input type="text" name="n${i}" value="${h(l.nome || "")}" placeholder="Nome" aria-label="Nome da líder ${i + 1}">
      <input type="tel" name="w${i}" value="${h(l.whatsapp ? foneBonito(l.whatsapp) : "")}" placeholder="WhatsApp" aria-label="WhatsApp da líder ${i + 1}"></div>`).join("")}
      <button class="btn prim">Salvar liderança</button></form></section>
  <section class="bloco"><h3>Textos da imagem</h3>
    <form id="formTextos">
      <label for="tVers">Versículo</label><input type="text" id="tVers" value="${h(t.versiculo)}" maxlength="90">
      <label for="tRef">Referência</label><input type="text" id="tRef" value="${h(t.referencia)}" maxlength="30">
      <label for="tRod">Mensagem do rodapé</label><input type="text" id="tRod" value="${h(t.rodape)}" maxlength="90">
      <div class="pe" style="justify-content:flex-start;margin-top:10px"><button class="btn prim">Salvar textos</button></div></form></section>
  <section class="bloco"><h3>Seu nome</h3><p class="resumo">Aparece no histórico quando você altera algo. Fica salvo só neste aparelho.</p>
    <form id="formAutor2" style="display:flex;gap:8px"><input type="text" id="autorNome2" value="${h(ls.get("kids_autor", ""))}" maxlength="40" placeholder="Seu nome"><button class="btn prim">Salvar</button></form></section>
  <section class="bloco"><h3>Histórico de alterações</h3><div id="logLista"></div></section>
  <section class="bloco"><h3>Cópias de segurança</h3>
    <p class="resumo">O site guarda uma cópia por dia. Se algo for apagado por engano, dá para voltar.</p>
    <div id="copias">${demo ? "Disponível no site publicado." : "Carregando…"}</div><div id="restaurarConfirma" hidden></div>
    <div class="pe" style="justify-content:flex-start"><button class="btn" data-acao="exportarjson">Baixar todos os dados (arquivo)</button></div></section>`;
}
function renderLog() {
  $("#logLista").innerHTML = E.historico.length ? E.historico.slice(0, 80).map((l) => `<div class="log-item"><b>${h(l.acao)}</b><p>${h(l.detalhe)}</p><small>${h(l.autor)}${l.aparelho ? " · " + h(l.aparelho) : ""} · ${h(quando(l.ts))}</small></div>`).join("") : `<div class="vazio-estado">Nenhuma alteração registrada ainda.</div>`;
}
async function carregarCopias() {
  try {
    const r = await fetch(API + "?backups=1", { cache: "no-store" });
    const { backups } = await r.json();
    $("#copias").innerHTML = backups.length ? `<div class="marcas">${backups.slice(0, 14).map((d) => `<button class="btn pequeno" data-restaurar="${h(d)}">${h(d.split("-").reverse().join("/"))}</button>`).join("")}</div>` : "Ainda não há cópias (a primeira é feita na primeira alteração do dia).";
  } catch { $("#copias").textContent = "Não foi possível carregar agora."; }
}

// ---------- Ações ----------
$("#mesAnt").onclick = () => { mes = somarMes(mes, -1); auxAberta.clear(); render(); };
$("#mesProx").onclick = () => { mes = somarMes(mes, 1); auxAberta.clear(); render(); };
$$("nav button").forEach((b) => (b.onclick = () => { aba = b.dataset.aba; ls.set("kids_aba", aba); render(); scrollTo({ top: 0 }); }));

$("#conteudo").addEventListener("change", (e) => {
  const s = e.target.closest("select[data-cargo]"); if (!s) return;
  const c = cultosDoMes(mes, true).find((x) => x.id === s.closest("[data-culto]").dataset.culto);
  const cargo = s.dataset.cargo, id = s.value;
  const cl = CLASSE[cargo.split(".")[0]];
  enviar([{ t: "slot", mes, culto: c.id, cargo, id }], { acao: id ? "Escalou" : "Tirou da escala",
    detalhe: `${ddmm(c.data)} · ${cargo.endsWith(".aux") ? "Auxiliar " : ""}${cl.curto}: ${id ? nomeDe(id) : "vaga vazia"}` });
});

$("#conteudo").addEventListener("click", (e) => {
  const b = e.target.closest("[data-acao]"); if (!b) return;
  const cultoEl = b.closest("[data-culto]");
  const c = cultoEl && cultosDoMes(mes, true).find((x) => x.id === cultoEl.dataset.culto);
  const tiaId = b.closest("[data-id]")?.dataset.id;
  switch (b.dataset.acao) {
    case "auto": return preencherAuto();
    case "exportar": return abrirExportar();
    case "dias": return abrirDias();
    case "extra": return abrirExtra();
    case "limpar":
      if (b.dataset.confirma) { enviar([{ t: "limpar", mes }], { acao: "Limpou a escala", detalhe: `${mesNome(mes)} de ${mes.slice(0, 4)}` }); return; }
      b.dataset.confirma = 1; b.textContent = "Toque de novo para limpar tudo"; b.classList.add("prim");
      setTimeout(() => { if (b.isConnected) { delete b.dataset.confirma; b.textContent = "Limpar mês"; b.classList.remove("prim"); } }, 4000);
      return;
    case "ocultar":
      return enviar([{ t: "culto.ocultar", mes, id: c.id, ocultar: !c.oculto }], { acao: c.oculto ? "Voltou culto para a escala" : "Tirou culto da escala", detalhe: `${ddmm(c.data)} (${DIAS[c.dia]})` });
    case "rmextra":
      return enviar([{ t: "extra.remover", mes, id: c.id }], { acao: "Removeu culto extra", detalhe: `${ddmm(c.data)} · ${c.extra}` });
    case "addaux": auxAberta.add(c.id + b.dataset.cargo); render(); $(`[data-culto="${c.id}"] select[data-cargo="${b.dataset.cargo}"]`)?.focus(); return;
    case "rmaux":
      auxAberta.delete(c.id + b.dataset.cargo);
      if (vagasDoCulto(c)[b.dataset.cargo]) enviar([{ t: "slot", mes, culto: c.id, cargo: b.dataset.cargo, id: "" }], { acao: "Tirou auxiliar", detalhe: ddmm(c.data) });
      else render();
      return;
    case "novatia": return abrirTia(null);
    case "editartia": return abrirTia(tiaId);
    case "indisp": return abrirIndisp(tiaId);
    case "exportarjson": {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(E, null, 2)], { type: "application/json" }));
      a.download = `escala-infantil-peniel-${new Date().toLocaleDateString("sv")}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      return;
    }
  }
});

$("#conteudo").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.id === "formLid") {
    const lideres = [0, 1, 2, 3].map((i) => ({ nome: f[`n${i}`]?.value.trim() || "", whatsapp: foneInt(f[`w${i}`]?.value) })).filter((l) => l.nome);
    enviar([{ t: "lideranca", lideres }], { acao: "Atualizou a liderança", detalhe: lideres.map((l) => l.nome).join(", ") || "sem nomes" });
    toast("Liderança salva.");
  } else if (f.id === "formTextos") {
    enviar([{ t: "textos", textos: { versiculo: $("#tVers").value, referencia: $("#tRef").value, rodape: $("#tRod").value } }], { acao: "Mudou os textos da imagem", detalhe: $("#tRod").value });
    toast("Textos salvos.");
  } else if (f.id === "formAutor2") {
    ls.set("kids_autor", $("#autorNome2").value.trim()); toast("Nome salvo neste aparelho.");
  }
});
$("#conteudo").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-restaurar]"); if (!b) return;
  const d = b.dataset.restaurar, box = $("#restaurarConfirma");
  box.hidden = false;
  box.innerHTML = `<p>Voltar todos os dados para como estavam no início do dia <b>${h(d.split("-").reverse().join("/"))}</b>? O que foi mudado depois disso será perdido para todos.</p><div class="acoes"><button class="btn pequeno" id="restNao">Não</button><button class="btn prim pequeno" id="restSim">Sim, restaurar</button></div>`;
  $("#restNao").onclick = () => (box.hidden = true);
  $("#restSim").onclick = async (ev) => {
    ev.target.disabled = true;
    try {
      const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ restaurar: d, autor: ls.get("kids_autor", ""), aparelho: aparelho() }) });
      if (!r.ok) throw new Error();
      servidor = await r.json(); pendentes = []; recalcular(); salvarLocal(); render(); toast("Cópia restaurada para todos.");
    } catch { toast("Não foi possível restaurar agora."); ev.target.disabled = false; }
  };
});

// Preenchimento automático: só as vagas vazias, dividindo por igual entre as tias
function preencherAuto() {
  const cultos = cultosDoMes(mes);
  if (!E.membros.length) { toast("Cadastre as tias primeiro."); return; }
  const cont = contagem();
  const antes = contagem(somarMes(mes, -1));
  const ultimo = {}; // último culto em que cada tia ficou (para não repetir seguido)
  const slots = {};
  let n = 0;
  cultos.forEach((c, i) => {
    const v = { ...vagasDoCulto(c) };
    for (const cl of c.classes) {
      if (v[cl]) { ultimo[v[cl]] = i; continue; }
      const cand = E.membros.filter((m) => m.classes.includes(cl) && !indisponivel(m.id, c.id) && !Object.values(v).includes(m.id));
      if (!cand.length) continue;
      cand.sort((a, b) => (cont[a.id] || 0) - (cont[b.id] || 0)
        || ((ultimo[a.id] === i - 1) - (ultimo[b.id] === i - 1))
        || (ultimo[a.id] ?? -9) - (ultimo[b.id] ?? -9)
        || (antes[a.id] || 0) - (antes[b.id] || 0)
        || Math.random() - 0.5);
      const pick = cand[0];
      v[cl] = pick.id; cont[pick.id] = (cont[pick.id] || 0) + 1; ultimo[pick.id] = i;
      (slots[c.id] ||= {})[cl] = pick.id; n++;
    }
  });
  if (!n) { toast("Não há vagas vazias para preencher."); return; }
  enviar([{ t: "lote", mes, slots }], { acao: "Preencheu automático", detalhe: `${n} vaga${n > 1 ? "s" : ""} em ${mesNome(mes).toLowerCase()}` });
  toast(`${n} vaga${n > 1 ? "s preenchidas" : " preenchida"}. Confira e ajuste se precisar.`);
}

// Tia
let tiaEditando = null;
function abrirTia(id) {
  tiaEditando = id;
  const m = id ? membro(id) : { nome: "", classes: CLASSES.map((c) => c.id), whatsapp: "", obs: "" };
  $("#tiaTitulo").textContent = id ? "Editar tia" : "Nova tia";
  $("#tiaNome").value = m.nome; $("#tiaFone").value = m.whatsapp ? foneBonito(m.whatsapp) : ""; $("#tiaObs").value = m.obs || "";
  $("#tiaClasses").innerHTML = CLASSES.map((c) => `<label><input type="checkbox" value="${c.id}"${m.classes.includes(c.id) ? " checked" : ""}>${h(c.nome)}</label>`).join("");
  $("#tiaRemover").hidden = !id; delete $("#tiaRemover").dataset.confirma; $("#tiaRemover").textContent = "Remover";
  abrir("#dlgTia"); $("#tiaNome").focus();
}
$("#formTia").addEventListener("submit", (e) => {
  e.preventDefault();
  const m = { id: tiaEditando || novoId(), nome: $("#tiaNome").value.trim(), classes: $$("#tiaClasses input:checked").map((x) => x.value), whatsapp: foneInt($("#tiaFone").value), obs: $("#tiaObs").value.trim() };
  if (!m.nome) return;
  enviar([{ t: "membro.salvar", m }], { acao: tiaEditando ? "Editou tia" : "Cadastrou tia", detalhe: m.nome });
  $("#dlgTia").close();
});
$("#tiaRemover").onclick = (e) => {
  const b = e.currentTarget;
  if (!b.dataset.confirma) { b.dataset.confirma = 1; b.textContent = "Confirmar remoção"; b.classList.add("prim"); return; }
  b.classList.remove("prim");
  enviar([{ t: "membro.remover", id: tiaEditando }], { acao: "Removeu tia", detalhe: nomeDe(tiaEditando) });
  $("#dlgTia").close();
};

// Indisponibilidade
let indispId = null;
function abrirIndisp(id) {
  indispId = id;
  $("#indispNome").textContent = nomeDe(id);
  const marcadas = E.indisp[mes]?.[id] || [];
  $("#indispLista").innerHTML = cultosDoMes(mes).map((c) => `<label><input type="checkbox" value="${h(c.id)}"${marcadas.includes(c.id) ? " checked" : ""}>${ddmm(c.data)} ${DIAS[c.dia].slice(0, 3)}${c.extra ? " · " + h(c.extra) : ""}</label>`).join("") || "Nenhum culto neste mês.";
  abrir("#dlgIndisp");
}
$("#formIndisp").addEventListener("submit", (e) => {
  e.preventDefault();
  const datas = $$("#indispLista input:checked").map((x) => x.value);
  enviar([{ t: "indisp", mes, id: indispId, datas }], { acao: "Marcou quando não pode", detalhe: `${nomeDe(indispId)}: ${datas.map(ddmm).join(", ") || "pode em todos"}` });
  $("#dlgIndisp").close();
});

// Dias e classes
function abrirDias() {
  const cfg = diasDoMes(E, mes);
  $("#diasLista").innerHTML = [0, 1, 2, 3, 4, 5, 6].map((d) => `<div class="diacfg"><b>${DIAS[d]}</b><div class="marcas">${CLASSES.map((c) => `<label><input type="checkbox" data-dia="${d}" value="${c.id}"${cfg[d]?.includes(c.id) ? " checked" : ""}>${h(c.curto)}</label>`).join("")}</div></div>`).join("");
  abrir("#dlgDias");
}
$("#formDias").addEventListener("submit", (e) => {
  e.preventDefault();
  const cfg = {};
  for (const x of $$("#diasLista input:checked")) (cfg[x.dataset.dia] ||= []).push(x.value);
  if (!Object.keys(cfg).length) { toast("Marque ao menos um dia."); return; }
  enviar([{ t: "dias", mes, cfg }], { acao: "Mudou dias e classes", detalhe: `A partir de ${mesNome(mes).toLowerCase()}: ${Object.keys(cfg).map((d) => DIAS[d]).join(", ")}` });
  $("#dlgDias").close();
});

// Culto extra
function abrirExtra() {
  $("#extraData").value = ""; $("#extraNome").value = "";
  const [a, n] = mes.split("-").map(Number);
  $("#extraData").min = `${mes}-01`; $("#extraData").max = `${mes}-${String(new Date(a, n, 0).getDate()).padStart(2, "0")}`;
  $("#extraClasses").innerHTML = CLASSES.map((c) => `<label><input type="checkbox" value="${c.id}" checked>${h(c.curto)}</label>`).join("");
  abrir("#dlgExtra");
}
$("#formExtra").addEventListener("submit", (e) => {
  e.preventDefault();
  const data = $("#extraData").value, classes = $$("#extraClasses input:checked").map((x) => x.value);
  if (data.slice(0, 7) !== mes) { toast("Escolha uma data deste mês."); return; }
  if (!classes.length) { toast("Marque ao menos uma classe."); return; }
  const culto = { id: `${data}-x${Math.random().toString(36).slice(2, 7)}`, data, nome: $("#extraNome").value.trim() || "Culto especial", classes };
  enviar([{ t: "extra.add", mes, culto }], { acao: "Adicionou culto extra", detalhe: `${ddmm(data)} · ${culto.nome}` });
  $("#dlgExtra").close();
});

// Autor
$("#formAutor").addEventListener("submit", (e) => { e.preventDefault(); ls.set("kids_autor", $("#autorNome").value.trim()); $("#dlgAutor").close(); });
$("#autorPular").onclick = () => { ls.set("kids_autor_pulou", true); $("#dlgAutor").close(); };

// ---------- Imagem da escala (também usada no PDF) ----------
const imgs = {};
const carregarImg = (src) => (imgs[src] ||= new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; }));
const CORES_TITULO = ["#e91e8c", "#f4913b", "#33c94a", "#29b6f6", "#9b59d0", "#ffb300"];
const COR_CAB = { data: "#1e3a8a", dia: "#9b59d0", c14: "#6cbf3a", c510: "#17aecf" };
const COR_CEL = { data: ["#ffe3ee", "#e3f1ff"], dia: ["#f2e6fb", "#f6eefc"], c14: ["#eaf6dc", "#f1f9e8"], c510: ["#dcf3fa", "#e9f8fc"] };

function rr(ctx, x, y, w, hh, r) { ctx.beginPath(); ctx.roundRect(x, y, w, hh, r); }
function caber(ctx, texto, maxW, tam, peso = 600) {
  let t = tam; ctx.font = `${peso} ${t}px Fredoka`;
  while (t > 14 && ctx.measureText(texto).width > maxW) { t -= 1; ctx.font = `${peso} ${t}px Fredoka`; }
  return t;
}
function quebrar(ctx, texto, maxW) {
  const linhas = []; let atual = "";
  for (const p of texto.split(/\s+/)) { const t = atual ? atual + " " + p : p; if (ctx.measureText(t).width > maxW && atual) { linhas.push(atual); atual = p; } else atual = t; }
  if (atual) linhas.push(atual);
  return linhas;
}
// Primeiro nome; se houver outra tia com o mesmo primeiro nome, o sobrenome vai embaixo entre parênteses
function nomeImagem(id) {
  const n = nomeDe(id).trim(); if (!n) return ["", ""];
  const [p, ...resto] = n.split(/\s+/);
  const repetido = E.membros.some((m) => m.id !== id && m.nome.trim().split(/\s+/)[0].toLowerCase() === p.toLowerCase());
  return [p, repetido && resto.length ? `(${resto.join(" ")})` : ""];
}

async function desenharEscala(cv) {
  await document.fonts.load("700 40px Fredoka").catch(() => {});
  const [logo, nuvem] = await Promise.all([carregarImg("logo.png"), carregarImg("nuvem.png")]);
  const t = { ...TEXTOS_PADRAO, ...(E.textos || {}) };
  const cultos = cultosDoMes(mes);
  const classes = CLASSES.map((c) => c.id).filter((id) => cultos.some((c) => c.classes.includes(id)));
  const W = 1080, M = 40;
  const linhas = cultos.map((c) => {
    const v = vagasDoCulto(c);
    const cel = classes.map((cl) => {
      if (!c.classes.includes(cl)) return null;
      const [n1, n2] = nomeImagem(v[cl]);
      const aux = v[`${cl}.aux`] ? `(aux.: ${nomeImagem(v[`${cl}.aux`])[0]})` : "";
      return { n1: n1 || "", sub: [n2, aux].filter(Boolean) };
    });
    const maxSub = Math.max(0, ...cel.map((x) => (x ? x.sub.length : 0)));
    return { c, cel, hh: maxSub ? 64 + 30 * maxSub : c.extra ? 96 : 76 };
  });
  const lid = (E.lideranca || []).filter((l) => l.nome);
  const ctx0 = cv.getContext("2d"); ctx0.font = "600 40px Fredoka";
  const rodLinhas = quebrar(ctx0, t.rodape || "", 560);
  const topoTab = 820;
  const corpo = linhas.reduce((s, l) => s + l.hh + 10, 0);
  const rodH = Math.max(230, 90 + rodLinhas.length * 50) + (lid.length ? 70 : 0);
  const H = topoTab + 104 + corpo + 30 + rodH;
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d");
  ctx.textBaseline = "middle"; ctx.textAlign = "center";

  // Fundo de céu com nuvens
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#bfeaff"); g.addColorStop(0.32, "#ffffff"); g.addColorStop(1, "#e6f7ff");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.9;
  if (nuvem) {
    ctx.drawImage(nuvem, -60, 40, 240, 193); ctx.drawImage(nuvem, W - 200, 210, 220, 177);
    ctx.drawImage(nuvem, W - 165, H - 135, 150, 121); ctx.drawImage(nuvem, -45, H - 150, 130, 105);
  }
  ctx.globalAlpha = 1;
  // Raios de sol nos cantos de cima
  ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 9; ctx.lineCap = "round";
  for (const [cx, cy, a0] of [[205, 92, Math.PI * 0.85], [W - 205, 92, Math.PI * -0.15]]) {
    for (let k = 0; k < 4; k++) { const a = a0 + k * 0.32; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30); ctx.lineTo(cx + Math.cos(a) * 62, cy + Math.sin(a) * 62); ctx.stroke(); }
  }

  // Logo
  if (logo) { const lh = 300, lw = lh * logo.width / logo.height; ctx.drawImage(logo, (W - lw) / 2, 22, lw, lh); }

  // Título
  ctx.fillStyle = "#1b2a6b"; ctx.font = "700 58px Fredoka"; ctx.fillText("Escala do", W / 2, 372);
  const titulo = (y, texto, tam) => {
    ctx.font = `700 ${tam}px Fredoka`;
    const letras = [...texto], larg = letras.map((l) => ctx.measureText(l).width), tot = larg.reduce((a, b) => a + b, 0);
    let x = (W - tot) / 2, k = 0;
    ctx.textAlign = "left"; ctx.lineJoin = "round";
    letras.forEach((l, i) => {
      if (l.trim()) {
        ctx.lineWidth = 14; ctx.strokeStyle = "#ffffff"; ctx.strokeText(l, x, y);
        ctx.lineWidth = 4; ctx.strokeStyle = "#1b2a6b"; ctx.strokeText(l, x, y);
        ctx.fillStyle = CORES_TITULO[k++ % CORES_TITULO.length]; ctx.fillText(l, x, y);
      }
      x += larg[i];
    });
    ctx.textAlign = "center";
  };
  titulo(448, "DEPARTAMENTO", 88);
  titulo(540, "INFANTIL", 88);

  // Mês
  const mesTxt = `${mesNome(mes)}/${mes.slice(0, 4)}`;
  ctx.font = "700 62px Fredoka"; const mw = ctx.measureText(mesTxt).width + 140;
  rr(ctx, (W - mw) / 2, 598, mw, 92, 46); ctx.fillStyle = "#ffd23f"; ctx.fill();
  ctx.setLineDash([10, 8]); ctx.strokeStyle = "#f4913b"; ctx.lineWidth = 4; rr(ctx, (W - mw) / 2 + 8, 606, mw - 16, 76, 38); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = "#1b2a6b"; ctx.fillText(mesTxt, W / 2, 646);
  ctx.fillStyle = "#e91e8c"; ctx.font = "700 40px Fredoka"; ctx.fillText("♥", (W - mw) / 2 + 40, 646); ctx.fillText("♥", (W + mw) / 2 - 40, 646);

  // Versículo
  if (t.versiculo) { ctx.fillStyle = "#1b2a6b"; caber(ctx, t.versiculo, W - 2 * M, 38, 500); ctx.fillText(t.versiculo, W / 2, 728); }
  if (t.referencia) {
    ctx.font = "600 26px Fredoka"; const rw = ctx.measureText(t.referencia.toUpperCase()).width + 44;
    rr(ctx, (W - rw) / 2, 752, rw, 42, 21); ctx.fillStyle = "#ffd0e4"; ctx.fill();
    ctx.fillStyle = "#c2185b"; ctx.fillText(t.referencia.toUpperCase(), W / 2, 774);
    ctx.strokeStyle = "#9fc3e0"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(M + 60, 773); ctx.lineTo((W - rw) / 2 - 14, 773); ctx.moveTo((W + rw) / 2 + 14, 773); ctx.lineTo(W - M - 60, 773); ctx.stroke();
  }

  // Tabela
  const G = 10, util = W - 2 * M - G * (1 + classes.length);
  const larg = { data: 200, dia: 180 };
  const lc = (util - larg.data - larg.dia) / Math.max(1, classes.length);
  const cols = [{ k: "data", w: larg.data, t: ["Data"] }, { k: "dia", w: larg.dia, t: ["Dia"] }, ...classes.map((cl) => ({ k: cl, w: lc, t: ["Classe", CLASSE[cl].curto] }))];
  let x = M;
  for (const col of cols) {
    col.x = x; x += col.w + G;
    rr(ctx, col.x, topoTab, col.w, 92, 20); ctx.fillStyle = COR_CAB[col.k]; ctx.fill();
    ctx.fillStyle = "#fff";
    if (col.t.length === 1) { ctx.font = "700 42px Fredoka"; ctx.fillText(col.t[0], col.x + col.w / 2, topoTab + 47); }
    else { ctx.font = "600 32px Fredoka"; ctx.fillText(col.t[0], col.x + col.w / 2, topoTab + 30); caber(ctx, col.t[1], col.w - 20, 36, 700); ctx.fillText(col.t[1], col.x + col.w / 2, topoTab + 64); }
  }
  let y = topoTab + 104;
  linhas.forEach((ln, i) => {
    const { c } = ln, par = c.dia === 0 ? 0 : 1;
    for (const col of cols) {
      rr(ctx, col.x, y, col.w, ln.hh, 16); ctx.fillStyle = COR_CEL[col.k][par]; ctx.fill();
      const cx = col.x + col.w / 2, cy = y + ln.hh / 2;
      ctx.fillStyle = "#1b2a6b";
      if (col.k === "data") { ctx.font = "700 46px Fredoka"; ctx.fillText(ddmm(c.data), cx, cy + 2); }
      else if (col.k === "dia") {
        if (c.extra) { ctx.font = "600 34px Fredoka"; ctx.fillText(DIAS[c.dia], cx, cy - 16); ctx.fillStyle = "#c2185b"; caber(ctx, c.extra, col.w - 16, 24, 600); ctx.fillText(c.extra, cx, cy + 24); }
        else { ctx.font = "600 38px Fredoka"; ctx.fillText(DIAS[c.dia], cx, cy + 2); }
      } else {
        const cel = ln.cel[classes.indexOf(col.k)];
        if (!cel) { ctx.fillStyle = "#1b2a6b"; rr(ctx, cx - 22, cy - 3, 44, 7, 4); ctx.fill(); }
        else if (!cel.n1) { ctx.fillStyle = "#9aa7c2"; ctx.font = "500 30px Fredoka"; ctx.fillText("a definir", cx, cy); }
        else if (!cel.sub.length) { caber(ctx, cel.n1, col.w - 24, 46, 600); ctx.fillText(cel.n1, cx, cy + 2); }
        else {
          const topo = cy - (44 + 28 * cel.sub.length) / 2;
          caber(ctx, cel.n1, col.w - 24, 42, 600); ctx.fillText(cel.n1, cx, topo + 24);
          cel.sub.forEach((s, k) => { caber(ctx, s, col.w - 20, 26, 500); ctx.fillText(s, cx, topo + 58 + k * 28); });
        }
      }
    }
    y += ln.hh + 10;
  });

  // Rodapé: placa com a mensagem
  y += 20;
  const pw = 640, ph = rodH - (lid.length ? 70 : 0) - 20;
  ctx.save(); ctx.translate(M + 20 + pw / 2, y + ph / 2); ctx.rotate(-0.025);
  rr(ctx, -pw / 2, -ph / 2, pw, ph, 28); ctx.fillStyle = "#ffe9b0"; ctx.fill();
  ctx.lineWidth = 8; ctx.strokeStyle = "#f4913b"; ctx.stroke();
  ctx.fillStyle = "#1b2a6b"; ctx.font = "600 40px Fredoka";
  rodLinhas.forEach((l, k) => ctx.fillText(l, 0, (k - (rodLinhas.length - 1) / 2) * 50 - 8));
  ctx.fillStyle = "#e91e8c"; ctx.font = "700 34px Fredoka"; ctx.fillText("♥", 0, ph / 2 - 30);
  ctx.restore();
  // Corações e flores à direita
  const fx = M + pw + 80;
  const flor = (cx, cy, r) => {
    ctx.fillStyle = "#ffc107"; for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5; ctx.beginPath(); ctx.ellipse(cx + Math.cos(a) * r, cy + Math.sin(a) * r, r * 0.55, r * 0.28, a, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = "#8d5524"; ctx.beginPath(); ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2); ctx.fill();
  };
  flor(fx + 60, y + ph / 2 - 10, 44); flor(fx + 210, y + ph / 2 + 30, 34);
  ctx.fillStyle = "#e91e8c"; ctx.font = "700 46px Fredoka"; ctx.fillText("♥", fx + 160, y + 30); ctx.fillText("♥", fx + 250, y + ph / 2 - 50);
  if (lid.length) {
    ctx.fillStyle = "#1b2a6b"; ctx.font = "500 26px Fredoka";
    const ltxt = "Liderança: " + lid.map((l) => l.nome + (l.whatsapp ? ` ${foneBonito(l.whatsapp)}` : "")).join("  ·  ");
    caber(ctx, ltxt, W - 2 * M, 28, 500); ctx.fillText(ltxt, W / 2, H - 42);
  }
  return cv;
}


// ---------- Modelo do PDF: folha A4 com cartões por semana (terça ao lado do domingo) ----------
const COR_DIA = (c) => (c.extra ? ["#e91e8c", "#fde7f3"] : c.dia === 0 ? ["#f4913b", "#fff1e3"] : ["#29b6f6", "#e6f7ff"]);
function semanaDe(iso) { // segunda-feira da semana
  const d = new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.toLocaleDateString("sv");
}
async function desenharPdf(cv) {
  await document.fonts.load("700 40px Fredoka").catch(() => {});
  const [logo, nuvem] = await Promise.all([carregarImg("logo.png"), carregarImg("nuvem.png")]);
  const t = { ...TEXTOS_PADRAO, ...(E.textos || {}) };
  const cultos = cultosDoMes(mes);
  const W = 1240, M = 56, G = 22;
  // Agrupa por semana
  const semanas = [];
  for (const c of cultos) { const k = semanaDe(c.data); let s = semanas.find((x) => x.k === k); if (!s) semanas.push((s = { k, cultos: [] })); s.cultos.push(c); }
  const porLinha = Math.max(2, ...semanas.map((s) => s.cultos.length));
  const cw = (W - 2 * M - G * (porLinha - 1)) / porLinha;
  const linhasDe = (c) => c.classes.reduce((n, cl) => n + (vagasDoCulto(c)[`${cl}.aux`] ? 2 : 1), 0);
  const altCard = (c) => 92 + linhasDe(c) * 66 + 14;
  semanas.forEach((s) => (s.h = Math.max(...s.cultos.map(altCard))));
  const topo = 400;
  const corpo = semanas.reduce((a, s) => a + s.h + G, 0);
  const lid = (E.lideranca || []).filter((l) => l.nome);
  const H = Math.max(1754, topo + corpo + 200 + (lid.length ? 50 : 0));
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d");
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);

  // Faixa do topo: céu, nuvens, logo à esquerda e título à direita
  const g = ctx.createLinearGradient(0, 0, 0, 330);
  g.addColorStop(0, "#8fd8fb"); g.addColorStop(1, "#d9f3ff");
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W, 0); ctx.lineTo(W, 300);
  ctx.bezierCurveTo(W * 0.7, 350, W * 0.3, 270, 0, 330); ctx.closePath(); ctx.fill();
  if (nuvem) { ctx.globalAlpha = 0.85; ctx.drawImage(nuvem, W - 230, 12, 170, 137); ctx.drawImage(nuvem, 420, 210, 120, 97); ctx.globalAlpha = 1; }
  if (logo) { const lh = 290, lw = lh * logo.width / logo.height; ctx.drawImage(logo, M - 10, 18, lw, lh); }
  const tx = M + 360;
  ctx.textAlign = "left"; ctx.fillStyle = "#1b2a6b"; ctx.font = "600 44px Fredoka"; ctx.fillText("Escala do", tx, 82);
  ctx.font = "700 76px Fredoka"; ctx.lineJoin = "round";
  let x = tx, k = 0;
  for (const [i, palavra] of ["Departamento", "Infantil"].entries()) {
    x = tx; const y = 146 + i * 78;
    for (const l of palavra) {
      ctx.lineWidth = 10; ctx.strokeStyle = "#fff"; ctx.strokeText(l, x, y);
      ctx.fillStyle = CORES_TITULO[k++ % CORES_TITULO.length]; ctx.fillText(l, x, y);
      x += ctx.measureText(l).width;
    }
  }
  const mesTxt = `${mesNome(mes)} ${mes.slice(0, 4)}`;
  ctx.font = "700 40px Fredoka"; const mw = ctx.measureText(mesTxt).width + 60;
  rr(ctx, tx, 274, mw, 58, 29); ctx.fillStyle = "#ffd23f"; ctx.fill();
  ctx.fillStyle = "#1b2a6b"; ctx.textAlign = "center"; ctx.fillText(mesTxt, tx + mw / 2, 304);

  // Versículo
  if (t.versiculo) {
    ctx.fillStyle = "#1b2a6b"; const vt = `“${t.versiculo.replace(/…$/, "")}…”` + (t.referencia ? `  ${t.referencia}` : "");
    caber(ctx, vt, W - 2 * M, 30, 500); ctx.fillText(vt, W / 2, 362);
  }

  // Cartões
  let y = topo;
  for (const s of semanas) {
    // Terça sempre na 1ª coluna e domingo na última, para as colunas ficarem alinhadas
    const pos = s.cultos.length < porLinha ? s.cultos.map((c) => (c.dia === 0 && !c.extra ? porLinha - 1 : s.cultos.indexOf(c))) : s.cultos.map((_, i) => i);
    s.cultos.forEach((c, i) => {
      const cx = M + pos[i] * (cw + G), [forte, claro] = COR_DIA(c), v = vagasDoCulto(c);
      ctx.save(); ctx.shadowColor = "#1b2a6b22"; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
      rr(ctx, cx, y, cw, s.h, 26); ctx.fillStyle = claro; ctx.fill(); ctx.restore();
      rr(ctx, cx, y, cw, 80, [26, 26, 0, 0]); ctx.fillStyle = forte; ctx.fill();
      ctx.fillStyle = "#fff"; ctx.textAlign = "left"; ctx.font = "700 52px Fredoka"; ctx.fillText(ddmm(c.data), cx + 22, y + 42);
      ctx.textAlign = "right"; ctx.font = "600 34px Fredoka"; ctx.fillText(DIAS[c.dia], cx + cw - 22, y + (c.extra ? 28 : 42));
      if (c.extra) { caber(ctx, c.extra, cw - 260, 24, 500); ctx.fillText(c.extra, cx + cw - 22, y + 60); }
      let ly = y + 92;
      for (const cl of c.classes) {
        for (const cargo of [cl, `${cl}.aux`]) {
          const aux = cargo.endsWith(".aux"); if (aux && !v[cargo]) continue;
          const bw = 168, cor = cl === "c14" ? "#6cbf3a" : "#17aecf";
          rr(ctx, cx + 18, ly + 8, bw, 50, 25);
          if (aux) { ctx.fillStyle = "#fff"; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = cor; ctx.stroke(); } else { ctx.fillStyle = cor; ctx.fill(); }
          ctx.fillStyle = aux ? cor : "#fff"; ctx.textAlign = "center";
          caber(ctx, aux ? `Aux. ${CLASSE[cl].curto}` : CLASSE[cl].curto, bw - 20, 24, 600); ctx.fillText(aux ? `Aux. ${CLASSE[cl].curto}` : CLASSE[cl].curto, cx + 18 + bw / 2, ly + 34);
          const nome = nomeDe(v[cargo]);
          ctx.textAlign = "left"; ctx.fillStyle = nome ? "#1b2a6b" : "#9aa7c2";
          caber(ctx, nome || "a definir", cw - bw - 60, nome ? 36 : 28, nome ? 600 : 500); ctx.fillText(nome || "a definir", cx + bw + 36, ly + 34);
          ly += 66;
        }
      }
    });
    // Espaço vazio na linha (semana sem domingo, por exemplo): enfeite de flores e corações
    for (let p = 0; p < porLinha; p++) if (!pos.includes(p)) {
      const ex = M + p * (cw + G) + cw / 2, ey = y + s.h / 2;
      const flor = (fx, fy, r) => { ctx.fillStyle = "#ffc107"; for (let q = 0; q < 10; q++) { const a = q * Math.PI / 5; ctx.beginPath(); ctx.ellipse(fx + Math.cos(a) * r, fy + Math.sin(a) * r, r * 0.55, r * 0.28, a, 0, Math.PI * 2); ctx.fill(); } ctx.fillStyle = "#8d5524"; ctx.beginPath(); ctx.arc(fx, fy, r * 0.62, 0, Math.PI * 2); ctx.fill(); };
      flor(ex - 70, ey + 10, 40); flor(ex + 60, ey - 20, 30);
      ctx.fillStyle = "#e91e8c"; ctx.font = "700 40px Fredoka"; ctx.textAlign = "center"; ctx.fillText("♥", ex + 10, ey + 50); ctx.fillText("♥", ex + 130, ey + 30);
      if (nuvem) ctx.drawImage(nuvem, ex - 210, ey - 70, 110, 89);
    }
    y += s.h + G;
  }

  // Rodapé
  const fy = H - (lid.length ? 150 : 110);
  ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 6; ctx.setLineDash([2, 14]); ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(M, fy - 34); ctx.lineTo(W - M, fy - 34); ctx.stroke(); ctx.setLineDash([]);
  ctx.textAlign = "center"; ctx.fillStyle = "#1b2a6b"; caber(ctx, t.rodape || "", W - 2 * M - 120, 36, 600); ctx.fillText(t.rodape || "", W / 2, fy + 10);
  const rw = ctx.measureText(t.rodape || "").width;
  ctx.fillStyle = "#e91e8c"; ctx.font = "700 36px Fredoka"; ctx.fillText("♥", W / 2 - rw / 2 - 34, fy + 10); ctx.fillText("♥", W / 2 + rw / 2 + 34, fy + 10);
  if (lid.length) {
    ctx.fillStyle = "#5d6b8a"; const lt = "Liderança: " + lid.map((l) => l.nome + (l.whatsapp ? ` ${foneBonito(l.whatsapp)}` : "")).join("  ·  ");
    caber(ctx, lt, W - 2 * M, 26, 500); ctx.fillText(lt, W / 2, fy + 62);
  }
  return cv;
}

const nomeArquivo = (ext) => `Escala_Infantil_${mesNome(mes)}_${mes.slice(0, 4)}_Peniel.${ext}`;
const blobDe = (cv, tipo, q) => new Promise((ok) => cv.toBlob(ok, tipo, q));
function baixar(blob, nome) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nome;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function mensagem() {
  const t = { ...TEXTOS_PADRAO, ...(E.textos || {}) };
  return [
    `📅 *ESCALA DO DEPARTAMENTO INFANTIL · ${mesNome(mes).toUpperCase()} ${mes.slice(0, 4)}*`,
    ``,
    `Queridas tias, confiram com carinho os dias em que vocês estão escaladas.`,
    `Se surgir algum imprevisto, avisem a liderança com antecedência para organizarmos a substituição.`,
    ``,
    t.versiculo ? `_“${t.versiculo.replace(/…$/, "")}…”_ (${t.referencia})` : "",
    ``,
    `${t.rodape} 🙌🏽`,
  ].filter((l, i, a) => l || a[i - 1]).join("\n");
}
let previaTipo = "img";
async function abrirExportar() {
  abrir("#dlgExportar");
  await mostrarPrevia();
}
async function mostrarPrevia() {
  $$("#previaAbas button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.p === previaTipo));
  await (previaTipo === "pdf" ? desenharPdf : desenharEscala)($("#previa"));
}
$("#previaAbas").onclick = (e) => { const b = e.target.closest("button"); if (b) { previaTipo = b.dataset.p; mostrarPrevia(); } };
const podeCompartilhar = (() => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(["x"], "x.jpg", { type: "image/jpeg" })] })); } catch { return false; } })();
$("#btnZap").hidden = !podeCompartilhar;
async function comBotao(btn, fn) { btn.disabled = true; try { await fn(); } catch (err) { console.error(err); toast("Não deu certo. Tente de novo."); } finally { btn.disabled = false; } }
$("#btnImg").onclick = (e) => comBotao(e.currentTarget, async () => { baixar(await blobDe(await desenharEscala(document.createElement("canvas")), "image/jpeg", 0.92), nomeArquivo("jpg")); toast("Imagem baixada."); });
$("#btnPdf").onclick = (e) => comBotao(e.currentTarget, async () => {
  const cv = await desenharPdf(document.createElement("canvas"));
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const esc = Math.min(200 / cv.width, 287 / cv.height), w = cv.width * esc, hh = cv.height * esc;
  doc.addImage(cv.toDataURL("image/jpeg", 0.92), "JPEG", (210 - w) / 2, (297 - hh) / 2, w, hh);
  baixar(doc.output("blob"), nomeArquivo("pdf")); toast("PDF baixado.");
});
$("#btnMsg").onclick = async () => { try { await navigator.clipboard.writeText(mensagem()); toast("Mensagem copiada. É só colar no WhatsApp."); } catch { toast("Não foi possível copiar aqui."); } };
$("#btnZap").onclick = (e) => comBotao(e.currentTarget, async () => {
  const blob = await blobDe(await desenharEscala(document.createElement("canvas")), "image/jpeg", 0.92);
  try { await navigator.clipboard.writeText(mensagem()); } catch {}
  try { await navigator.share({ files: [new File([blob], nomeArquivo("jpg"), { type: "image/jpeg" })], text: mensagem() }); }
  catch (err) { if (err?.name !== "AbortError") { baixar(blob, nomeArquivo("jpg")); toast("Não deu para compartilhar direto. A imagem foi baixada."); } }
});

// ---------- Início ----------
recalcular();
render();
mostrarStatus();
buscar(true);
setInterval(() => buscar(), 12000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") buscar(); });
addEventListener("online", () => { descarregar(); buscar(); });
window.__kids = { desenharEscala, desenharPdf, get E() { return E; }, set mes(m) { mes = m; render(); } };
