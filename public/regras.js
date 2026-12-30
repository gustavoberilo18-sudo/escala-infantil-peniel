// Regras da Escala do Departamento Infantil (usadas pelo site e pelo servidor)

export const CLASSES = [
  { id: "c14", nome: "Classe 1 a 4 anos", curto: "1 a 4 anos" },
  { id: "c510", nome: "Classe 5 a 10 anos", curto: "5 a 10 anos" },
];
export const IDS_CLASSE = CLASSES.map((c) => c.id);
// Cada classe tem a vaga da tia e, se precisar, uma auxiliar
export const CARGOS = IDS_CLASSE.flatMap((c) => [c, `${c}.aux`]);
// Padrão: domingo com as duas classes, terça só a de 5 a 10 anos
export const DIAS_PADRAO = { 0: ["c14", "c510"], 2: ["c510"] };
export const TEXTOS_PADRAO = {
  versiculo: "Ensina a criança no caminho em que deve andar…",
  referencia: "Provérbios 22:6",
  rodape: "Que Deus continue abençoando nosso ministério infantil!",
};

export const RE_MES = /^\d{4}-(0[1-9]|1[0-2])$/;
export const RE_CULTO = /^\d{4}-\d{2}-\d{2}(-[a-z0-9]{1,16})?$/;
export const RE_ID = /^[a-z0-9]{1,40}$/i;

export function estadoVazio() {
  return {
    v: 0,
    atualizadoEm: 0,
    membros: [],     // [{ id, nome, classes: ["c14","c510"], whatsapp, obs }]
    lideranca: [],   // [{ nome, whatsapp }]
    escala: {},      // { "2026-12": { "2026-12-06": { c14: id, c510: id, "c510.aux": id } } }
    indisp: {},      // { "2026-12": { idTia: ["2026-12-06"] } }
    extras: {},      // { "2026-12": [{ id, data, nome, classes }] }
    ocultos: {},     // { "2026-12": ["2026-12-27"] }
    dias: {},        // { "2026-12": { 0: ["c14","c510"], 2: ["c510"] } } vale para os meses seguintes
    textos: { ...TEXTOS_PADRAO },
    historico: [],
  };
}

// Configuração de dias e classes válida para o mês (herda do último mês configurado)
export function diasDoMes(e, m) {
  const cfg = e.dias || {};
  if (cfg[m]) return cfg[m];
  const ant = Object.keys(cfg).filter((k) => k < m).sort().pop();
  return ant ? cfg[ant] : DIAS_PADRAO;
}

const txt = (s, max = 80) => String(s ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max);
const fone = (s) => String(s ?? "").replace(/\D/g, "").slice(0, 15);
const soClasses = (l) => IDS_CLASSE.filter((c) => (Array.isArray(l) ? l : []).includes(c));

export function aplicarOp(e, op) {
  if (!op || typeof op !== "object") return;
  const mes = op.mes;
  if (mes !== undefined && !RE_MES.test(mes)) throw new Error("mês inválido");

  switch (op.t) {
    case "slot": {
      if (!RE_CULTO.test(op.culto) || !CARGOS.includes(op.cargo)) throw new Error("vaga inválida");
      const m = (e.escala[mes] ||= {});
      const c = (m[op.culto] ||= {});
      if (op.id && RE_ID.test(op.id)) c[op.cargo] = op.id;
      else delete c[op.cargo];
      if (!Object.keys(c).length) delete m[op.culto];
      break;
    }
    case "lote": { // só preenche vagas vazias
      const m = (e.escala[mes] ||= {});
      for (const [culto, vagas] of Object.entries(op.slots || {})) {
        if (!RE_CULTO.test(culto)) continue;
        const c = (m[culto] ||= {});
        for (const [cargo, id] of Object.entries(vagas || {})) {
          if (CARGOS.includes(cargo) && RE_ID.test(id) && !c[cargo]) c[cargo] = id;
        }
        if (!Object.keys(c).length) delete m[culto];
      }
      break;
    }
    case "limpar": {
      delete e.escala[mes];
      break;
    }
    case "membro.salvar": {
      const d = op.m || {};
      if (!RE_ID.test(d.id) || !txt(d.nome)) throw new Error("integrante inválida");
      const membro = { id: d.id, nome: txt(d.nome, 60), classes: soClasses(d.classes), whatsapp: fone(d.whatsapp), obs: txt(d.obs, 120) };
      const i = e.membros.findIndex((x) => x.id === d.id);
      if (i >= 0) e.membros[i] = membro;
      else if (e.membros.length < 300) e.membros.push(membro);
      break;
    }
    case "membro.remover": {
      e.membros = e.membros.filter((x) => x.id !== op.id);
      break;
    }
    case "lideranca": {
      e.lideranca = (op.lideres || []).slice(0, 4)
        .map((l) => ({ nome: txt(l.nome, 60), whatsapp: fone(l.whatsapp) }))
        .filter((l) => l.nome);
      break;
    }
    case "indisp": {
      if (!RE_ID.test(op.id)) throw new Error("integrante inválida");
      const m = (e.indisp[mes] ||= {});
      const datas = (op.datas || []).filter((d) => RE_CULTO.test(d)).slice(0, 40);
      if (datas.length) m[op.id] = datas; else delete m[op.id];
      break;
    }
    case "extra.add": {
      const c = op.culto || {};
      if (!RE_CULTO.test(c.id) || !/^\d{4}-\d{2}-\d{2}$/.test(c.data) || c.data.slice(0, 7) !== mes) throw new Error("culto inválido");
      const classes = soClasses(c.classes);
      if (!classes.length) throw new Error("escolha ao menos uma classe");
      const lista = (e.extras[mes] ||= []);
      if (!lista.some((x) => x.id === c.id) && lista.length < 20) lista.push({ id: c.id, data: c.data, nome: txt(c.nome, 40) || "Culto especial", classes });
      break;
    }
    case "extra.remover": {
      e.extras[mes] = (e.extras[mes] || []).filter((x) => x.id !== op.id);
      if (e.escala[mes]) delete e.escala[mes][op.id];
      break;
    }
    case "culto.ocultar": {
      if (!RE_CULTO.test(op.id)) throw new Error("culto inválido");
      const lista = new Set(e.ocultos[mes] || []);
      op.ocultar ? lista.add(op.id) : lista.delete(op.id);
      e.ocultos[mes] = [...lista];
      break;
    }
    case "dias": {
      const cfg = {};
      for (const [dia, classes] of Object.entries(op.cfg || {})) {
        const n = Number(dia);
        if (Number.isInteger(n) && n >= 0 && n <= 6) { const l = soClasses(classes); if (l.length) cfg[n] = l; }
      }
      if (!Object.keys(cfg).length) throw new Error("escolha ao menos um dia");
      (e.dias ||= {})[mes] = cfg;
      break;
    }
    case "textos": {
      e.textos = {
        versiculo: txt(op.textos?.versiculo, 90),
        referencia: txt(op.textos?.referencia, 30),
        rodape: txt(op.textos?.rodape, 90),
      };
      break;
    }
    case "historico.limpar": {
      e.historico = [];
      break;
    }
    default:
      throw new Error("operação desconhecida");
  }
}

export { txt };
