const REPO_OWNER = "CMagnoDFB";
const REPO_NAME = "raizes-de-milagres";

const GEN_LABELS = {
  1: "Geração 1 · Raiz",
  2: "Geração 2 · Pais e Tios",
  3: "Geração 3 · Avós e Tios-Avós",
  4: "Geração 4 · Bisavós",
  5: "Geração 5 · Trisavós",
  6: "Geração 6 · Tetravós",
  7: "Geração 7 · Pentavós",
  8: "Geração 8 · Hexavós",
};

const DOC_TYPE_LABELS = {
  casamento_catolico: "Casamento Católico",
  batismo_catolico: "Batismo Católico",
  obito_civil: "Registro Civil · Óbito",
  casamento_civil: "Registro Civil · Casamento",
};

const state = {
  data: null,
  peopleById: new Map(),
  docsById: new Map(),
  unions: [],
  treeView: "pedigree",
  branch: "todos",
  query: "",
  viewer: {
    scale: 1,
    rotate: 0,
    x: 0,
    y: 0,
    dragging: false,
    startX: 0,
    startY: 0,
  },
};

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "className") node.className = v;
    else if (k === "textContent") node.textContent = v;
    else if (k.startsWith("data-")) node.setAttribute(k, String(v));
    else if (k === "hidden") node.hidden = Boolean(v);
    else node.setAttribute(k, String(v));
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child === null || child === undefined || child === false) continue;
    node.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

function formatDatePt(info) {
  if (!info || !info.data) return "";
  const raw = String(info.data);
  const months = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const prefix = info.aproximado ? "~" : "";
  const mFull = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (mFull) {
    return `${prefix}${Number(mFull[3])} ${months[Number(mFull[2]) - 1]} ${mFull[1]}`;
  }
  const mMonth = raw.match(/^(\d{4})-(\d{2})$/);
  if (mMonth) {
    return `${prefix}${months[Number(mMonth[2]) - 1]}/${mMonth[1]}`;
  }
  return `${prefix}${raw}`;
}

function yearOnly(info) {
  if (!info || !info.data) return "";
  const m = String(info.data).match(/(\d{4})/);
  if (!m) return "";
  return `${info.aproximado ? "~" : ""}${m[1]}`;
}

function lifeSpan(person) {
  if (person.vivo) return "Familiar vivo";
  const b = yearOnly(person.nascimento) || yearOnly(person.batismo);
  const d = yearOnly(person.obito);
  if (b && d) return `${b} – ${d}`;
  if (b) return `n. ${b}`;
  if (d) return `† ${d}`;
  return "Séc. XIX–XX";
}

function getParentsOf(personId) {
  const parents = [];
  for (const u of state.unions) {
    if ((u.filhosIds || []).includes(personId)) {
      if (u.pessoa1Id && state.peopleById.has(u.pessoa1Id)) parents.push(state.peopleById.get(u.pessoa1Id));
      if (u.pessoa2Id && state.peopleById.has(u.pessoa2Id)) parents.push(state.peopleById.get(u.pessoa2Id));
    }
  }
  return parents;
}

function getUnionsOf(personId) {
  return state.unions.filter((u) => u.pessoa1Id === personId || u.pessoa2Id === personId);
}

function getDocsForPerson(person) {
  const ids = new Set(person.fontes || []);
  for (const u of getUnionsOf(person.id)) {
    for (const f of u.fontes || []) ids.add(f);
  }
  return [...ids].map((id) => state.docsById.get(id)).filter(Boolean);
}

function getPeopleForDoc(docId) {
  const matched = new Map();
  for (const p of state.data.pessoas) {
    if ((p.fontes || []).includes(docId)) matched.set(p.id, p);
  }
  for (const u of state.unions) {
    if ((u.fontes || []).includes(docId)) {
      if (state.peopleById.has(u.pessoa1Id)) matched.set(u.pessoa1Id, state.peopleById.get(u.pessoa1Id));
      if (state.peopleById.has(u.pessoa2Id)) matched.set(u.pessoa2Id, state.peopleById.get(u.pessoa2Id));
    }
  }
  return [...matched.values()];
}

function matchesFilters(person) {
  if (state.branch === "paterno" && person.lado !== "paterno" && person.lado !== "raiz") return false;
  if (state.branch === "materno" && person.lado !== "materno" && person.lado !== "raiz") return false;
  if (state.branch === "com-documentos") {
    const hasImgDoc = getDocsForPerson(person).some((d) => Boolean(d.imagem));
    if (!hasImgDoc) return false;
  }
  if (!state.query) return true;
  const q = state.query.toLowerCase();
  const hay = [
    person.nome,
    ...(person.nomesAlternativos || []),
    person.notas || "",
    person.nascimento?.local || "",
    person.nascimento?.data || "",
    person.obito?.data || "",
    person.lado || "",
  ]
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

/* ======================== TEMA ======================== */
function initTheme() {
  const saved = localStorage.getItem("raizes-theme");
  if (saved === "light" || saved === "dark") {
    document.documentElement.setAttribute("data-theme", saved);
  }
  const btn = document.getElementById("theme-toggle");
  btn?.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") || "auto";
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const effective = current === "auto" ? (prefersDark ? "dark" : "light") : current;
    const next = effective === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("raizes-theme", next);
  });
}

/* ======================== HERO & STATS ======================== */
function renderStats() {
  const pessoas = state.data.pessoas;
  const maxGen = Math.max(...pessoas.map((p) => p.geracao || 1));
  const relics = state.data.documentos.filter((d) => Boolean(d.imagem));
  const years = [
    ...pessoas.map((p) => (p.nascimento?.data || "").match(/\d{4}/)?.[0]),
    ...state.data.documentos.map((d) => (d.data || "").match(/\d{4}/)?.[0]),
  ]
    .map(Number)
    .filter((n) => n >= 1700 && n <= 2026);
  const oldestYear = years.length ? Math.min(...years) : 1892;

  document.getElementById("stat-geracoes").textContent = String(maxGen);
  document.getElementById("stat-pessoas").textContent = String(pessoas.length);
  document.getElementById("stat-reliquias").textContent = String(relics.length);
  document.getElementById("stat-ano").textContent = String(oldestYear);
  document.getElementById("footer-updated").textContent = `Atualizado em ${state.data.meta.atualizadoEm}`;

  const datalist = document.getElementById("pessoas-datalist");
  datalist.replaceChildren();
  for (const p of pessoas) {
    datalist.append(el("option", { value: p.nome }));
  }
}

/* ======================== PEDIGREE INTERATIVO ======================== */
function buildDirectPedigreeOrder() {
  // Ordena linhagem direta da Raiz (G1) para G2, G3, G4, G5, G6...
  const cols = new Map();
  const visited = new Set();

  function addToCol(gen, person) {
    if (!person || visited.has(person.id)) return;
    visited.add(person.id);
    if (!cols.has(gen)) cols.set(gen, []);
    cols.get(gen).push(person);
  }

  const root = state.peopleById.get(state.data.meta.titularId) || state.data.pessoas[0];
  addToCol(1, root);

  const maxGen = Math.max(...state.data.pessoas.map((p) => p.geracao || 1));
  for (let g = 1; g < maxGen; g += 1) {
    const current = cols.get(g) || [];
    for (const p of current) {
      const parents = getParentsOf(p.id);
      // Ordena: pai antes da mãe
      parents.sort((a, b) => (a.sexo === "M" ? -1 : 1) - (b.sexo === "M" ? -1 : 1));
      for (const par of parents) {
        addToCol(g + 1, par);
      }
    }
  }
  return cols;
}

function renderPedigree() {
  const container = document.getElementById("pedigree-columns");
  container.replaceChildren();

  const cols = buildDirectPedigreeOrder();
  const gens = [...cols.keys()].sort((a, b) => a - b);

  for (const g of gens) {
    const people = cols.get(g);
    const colBody = el("div", { className: "pedigree-col-body" });

    for (const p of people) {
      const docs = getDocsForPerson(p);
      const imgCount = docs.filter((d) => Boolean(d.imagem)).length;
      const isMatched = matchesFilters(p);
      const hasActiveFilter = state.branch !== "todos" || Boolean(state.query);

      const tags = el("div", { className: "tree-node-tags" });
      if (p.vivo) {
        tags.append(el("span", { className: "mini-tag", textContent: "Privado" }));
      }
      if (imgCount > 0) {
        tags.append(
          el("span", {
            className: "mini-tag has-doc",
            textContent: imgCount === 1 ? "📜 1 relíquia" : `📜 ${imgCount} relíquias`,
          })
        );
      }
      if (p.emAuditoria) {
        tags.append(el("span", { className: "mini-tag audit", textContent: "Em auditoria" }));
      }

      const btn = el(
        "button",
        {
          type: "button",
          className: [
            "tree-node",
            `lado-${p.lado || "raiz"}`,
            hasActiveFilter && !isMatched ? "is-dimmed" : "",
            Boolean(state.query) && isMatched ? "is-match" : "",
          ]
            .filter(Boolean)
            .join(" "),
          "data-person-id": p.id,
        },
        [
          el("span", { className: "tree-node-name", textContent: p.nome }),
          el("span", { className: "tree-node-meta", textContent: lifeSpan(p) }),
          tags.childElementCount ? tags : null,
        ]
      );
      btn.addEventListener("click", () => openPersonDialog(p.id));
      colBody.append(btn);
    }

    const col = el("div", { className: "pedigree-col" }, [
      el("div", { className: "pedigree-col-header", textContent: GEN_LABELS[g] || `Geração ${g}` }),
      colBody,
    ]);
    container.append(col);
  }

  requestAnimationFrame(drawPedigreeConnectors);
}

function drawPedigreeConnectors() {
  const stage = document.getElementById("pedigree-stage");
  const svg = document.getElementById("pedigree-svg");
  if (!stage || !svg || stage.offsetParent === null) return;

  const stageRect = stage.getBoundingClientRect();
  svg.setAttribute("viewBox", `0 0 ${stage.scrollWidth} ${stage.scrollHeight}`);
  svg.replaceChildren();

  const nodeEls = new Map();
  for (const btn of stage.querySelectorAll(".tree-node[data-person-id]")) {
    nodeEls.set(btn.getAttribute("data-person-id"), btn);
  }

  const ns = "http://www.w3.org/2000/svg";
  for (const [childId, childEl] of nodeEls.entries()) {
    const parents = getParentsOf(childId).filter((par) => nodeEls.has(par.id));
    if (!parents.length) continue;

    const cRect = childEl.getBoundingClientRect();
    const x1 = cRect.right - stageRect.left;
    const y1 = cRect.top + cRect.height / 2 - stageRect.top;

    for (const par of parents) {
      const pEl = nodeEls.get(par.id);
      const pRect = pEl.getBoundingClientRect();
      const x2 = pRect.left - stageRect.left;
      const y2 = pRect.top + pRect.height / 2 - stageRect.top;
      const midX = x1 + (x2 - x1) * 0.5;

      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`);
      path.setAttribute("fill", "none");
      path.setAttribute(
        "stroke",
        par.lado === "materno" ? "var(--materno)" : par.lado === "paterno" ? "var(--accent)" : "var(--gold)"
      );
      path.setAttribute("stroke-opacity", childEl.classList.contains("is-dimmed") ? "0.14" : "0.42");
      path.setAttribute("stroke-width", "2");
      if (par.emAuditoria) path.setAttribute("stroke-dasharray", "5 4");
      svg.append(path);
    }
  }
}

/* ======================== LISTA POR GERAÇÃO ======================== */
function renderGenerations() {
  const panel = document.getElementById("generations-panel");
  panel.replaceChildren();

  const filtered = state.data.pessoas.filter(matchesFilters);
  if (!filtered.length) {
    panel.append(
      el("div", {
        className: "empty-state",
        textContent: "Nenhum familiar encontrado com esse filtro. Tente limpar a busca ou escolher 'Todos'.",
      })
    );
    return;
  }

  const byGen = new Map();
  for (const p of filtered) {
    const g = p.geracao || 1;
    if (!byGen.has(g)) byGen.set(g, []);
    byGen.get(g).push(p);
  }

  for (const g of [...byGen.keys()].sort((a, b) => a - b)) {
    const groupPeople = byGen.get(g);
    const grid = el("div", { className: "cards-grid" });

    for (const p of groupPeople) {
      const docs = getDocsForPerson(p);
      const imgCount = docs.filter((d) => Boolean(d.imagem)).length;
      const badges = el("div", { className: "tree-node-tags" }, [
        el("span", {
          className: `badge badge-${p.lado || "raiz"}`,
          textContent: p.lado === "paterno" ? "Paterno" : p.lado === "materno" ? "Materno" : "Raiz",
        }),
        p.vivo ? el("span", { className: "badge badge-vivo", textContent: "Vivo · Privado" }) : null,
        imgCount > 0
          ? el("span", { className: "badge badge-doc", textContent: `📜 ${imgCount} relíquia${imgCount > 1 ? "s" : ""}` })
          : null,
        p.emAuditoria ? el("span", { className: "badge badge-audit", textContent: "Em auditoria" }) : null,
      ]);

      const card = el(
        "button",
        {
          type: "button",
          className: `person-card lado-${p.lado || "raiz"}`,
        },
        [
          badges,
          el("h4", { textContent: p.nome }),
          el("p", {
            textContent: p.vivo
              ? "Dados pessoais protegidos (familiar vivo)."
              : `${lifeSpan(p)}${p.nascimento?.local ? ` · ${p.nascimento.local}` : ""}`,
          }),
          !p.vivo && p.resumo ? el("p", { textContent: p.resumo }) : null,
        ]
      );
      card.addEventListener("click", () => openPersonDialog(p.id));
      grid.append(card);
    }

    panel.append(
      el("div", { className: "gen-group" }, [
        el("div", { className: "gen-group-title" }, [
          el("h3", { textContent: GEN_LABELS[g] || `Geração ${g}` }),
          el("span", { textContent: `${groupPeople.length} pessoa${groupPeople.length > 1 ? "s" : ""}` }),
        ]),
        grid,
      ])
    );
  }
}

/* ======================== RELÍQUIAS ======================== */
function renderRelics() {
  const grid = document.getElementById("relics-grid");
  grid.replaceChildren();

  const docs = state.data.documentos
    .filter((d) => Boolean(d.imagem))
    .sort((a, b) => (a.data || "").localeCompare(b.data || ""));

  for (const doc of docs) {
    const year = (doc.data || "").slice(0, 4) || "Séc. XIX";
    const thumbBtn = el(
      "button",
      {
        type: "button",
        className: "relic-thumb-btn",
        "aria-label": `Abrir relíquia em alta resolução: ${doc.titulo}`,
      },
      [
        el("img", {
          src: doc.imagem,
          alt: doc.titulo,
          loading: "lazy",
          decoding: "async",
        }),
        el("span", { className: "relic-year-pill", textContent: year }),
        el("span", { className: "relic-zoom-pill", textContent: "🔍 Ampliar" }),
      ]
    );
    thumbBtn.addEventListener("click", () => openRelicDialog(doc.id));

    const openTextBtn = el("button", {
      type: "button",
      className: "text-link-btn",
      textContent: "Ler transcrição →",
    });
    openTextBtn.addEventListener("click", () => openRelicDialog(doc.id));

    const card = el("article", { className: "relic-card" }, [
      thumbBtn,
      el("div", { className: "relic-body" }, [
        el("span", { className: "badge badge-doc", textContent: DOC_TYPE_LABELS[doc.tipo] || "Documento" }),
        el("h3", { textContent: doc.titulo }),
        el("p", { textContent: doc.destaque || doc.local }),
        el("div", { className: "relic-card-footer" }, [
          el("span", { textContent: formatDatePt({ data: doc.data }) || doc.data }),
          openTextBtn,
        ]),
      ]),
    ]);
    grid.append(card);
  }
}

/* ======================== LINHA DO TEMPO ======================== */
function renderTimeline() {
  const list = document.getElementById("timeline-list");
  list.replaceChildren();

  for (const item of state.data.linhaDoTempo || []) {
    const actions = el("div", { className: "timeline-actions" });
    if (item.docId && state.docsById.has(item.docId)) {
      const b = el("button", { type: "button", className: "text-link-btn", textContent: "📜 Ver manuscrito original →" });
      b.addEventListener("click", () => openRelicDialog(item.docId));
      actions.append(b);
    }
    if (item.personId && state.peopleById.has(item.personId)) {
      const b = el("button", { type: "button", className: "text-link-btn", textContent: "👤 Abrir ficha →" });
      b.addEventListener("click", () => openPersonDialog(item.personId));
      actions.append(b);
    }

    list.append(
      el("li", { className: `timeline-item is-${item.categoria || "paterno"}` }, [
        el("span", { className: "timeline-date", textContent: item.dataTexto }),
        el("h3", { textContent: item.titulo }),
        el("p", { textContent: item.descricao }),
        actions.childElementCount ? actions : null,
      ])
    );
  }
}

/* ======================== MEMÓRIAS & MISTÉRIOS ======================== */
function renderMemories() {
  const list = document.getElementById("memories-list");
  list.replaceChildren();
  for (const m of state.data.contribuicoesFamilia || []) {
    list.append(
      el("article", { className: "memory-card" }, [
        el("h3", { textContent: m.tema }),
        el("p", { textContent: m.relato }),
        el("small", { textContent: `Registrado por ${m.autor} · ${m.data}` }),
      ])
    );
  }

  const mysteries = document.getElementById("open-mysteries-list");
  mysteries.replaceChildren();
  for (const item of state.data.misteriosAbertos || []) {
    mysteries.append(el("li", { textContent: item }));
  }
}

/* ======================== MODAL: FICHA DA PESSOA ======================== */
function openPersonDialog(personId) {
  const p = state.peopleById.get(personId);
  if (!p) return;

  const dialog = document.getElementById("person-dialog");
  const badges = document.getElementById("person-badges");
  const title = document.getElementById("person-dialog-title");
  const subtitle = document.getElementById("person-subtitle");
  const body = document.getElementById("person-dialog-body");

  badges.replaceChildren(
    ...[
      el("span", {
        className: `badge badge-${p.lado || "raiz"}`,
        textContent: p.lado === "paterno" ? "Ramo Paterno" : p.lado === "materno" ? "Ramo Materno" : "Raiz da Família",
      }),
      el("span", { className: "badge badge-vivo", textContent: GEN_LABELS[p.geracao] || `Geração ${p.geracao}` }),
      p.emAuditoria ? el("span", { className: "badge badge-audit", textContent: "Em auditoria documental" }) : null,
    ].filter(Boolean)
  );

  title.textContent = p.nome;
  subtitle.textContent = p.vivo
    ? "Familiar vivo — dados pessoais ocultos por privacidade."
    : [lifeSpan(p), p.nascimento?.local || "Milagres, Ceará, Brasil"].filter(Boolean).join(" · ");

  body.replaceChildren();

  if (p.vivo) {
    body.append(
      el("div", {
        className: "note-box",
        textContent:
          "Por respeito à privacidade dos familiares vivos, este site público exibe apenas o primeiro nome, sem datas de nascimento ou identificadores pessoais.",
      })
    );
  } else {
    const infoGrid = el("dl", { className: "info-grid" });
    if (p.nascimento) {
      infoGrid.append(
        el("div", { className: "info-tile" }, [
          el("dt", { textContent: "Nascimento" }),
          el("dd", { textContent: [formatDatePt(p.nascimento), p.nascimento.local].filter(Boolean).join(" · ") }),
        ])
      );
    }
    if (p.batismo) {
      infoGrid.append(
        el("div", { className: "info-tile" }, [
          el("dt", { textContent: "Batismo" }),
          el("dd", { textContent: [formatDatePt(p.batismo), p.batismo.local].filter(Boolean).join(" · ") }),
        ])
      );
    }
    if (p.obito) {
      infoGrid.append(
        el("div", { className: "info-tile" }, [
          el("dt", { textContent: "Falecimento" }),
          el("dd", { textContent: [formatDatePt(p.obito), p.obito.local].filter(Boolean).join(" · ") }),
        ])
      );
    }
    if (p.nomesAlternativos?.length) {
      infoGrid.append(
        el("div", { className: "info-tile" }, [
          el("dt", { textContent: "Grafias em registros" }),
          el("dd", { textContent: p.nomesAlternativos.join(" / ") }),
        ])
      );
    }
    if (infoGrid.childElementCount) body.append(infoGrid);

    if (p.notas) {
      body.append(el("div", { className: "note-box", textContent: p.notas }));
    }
  }

  // Pais
  const parents = getParentsOf(p.id);
  if (parents.length) {
    const pills = el("div", { className: "linked-pills" });
    for (const par of parents) {
      const btn = el("button", { type: "button", className: "person-pill", textContent: par.nome });
      btn.addEventListener("click", () => openPersonDialog(par.id));
      pills.append(btn);
    }
    body.append(el("div", { className: "rel-section" }, [el("h3", { textContent: "Pais" }), pills]));
  }

  // Uniões / Cônjuges / Filhos
  const unions = getUnionsOf(p.id);
  if (unions.length) {
    for (const u of unions) {
      const spouseId = u.pessoa1Id === p.id ? u.pessoa2Id : u.pessoa1Id;
      const spouse = state.peopleById.get(spouseId);
      const section = el("div", { className: "rel-section" });
      const uTitle = spouse ? `União com ${spouse.nome}` : "Família";
      section.append(el("h3", { textContent: uTitle }));

      const details = [];
      if (!p.vivo && !(spouse?.vivo) && u.data) details.push(`Casamento: ${formatDatePt({ data: u.data })}`);
      if (!p.vivo && !(spouse?.vivo) && u.local) details.push(u.local);
      if (u.dispensaMatrimonial) details.push(`Dispensa: ${u.dispensaMatrimonial}`);
      if (details.length) {
        section.append(el("p", { className: "modal-subtitle", textContent: details.join(" · ") }));
      }

      const pills = el("div", { className: "linked-pills" });
      if (spouse) {
        const spBtn = el("button", { type: "button", className: "person-pill", textContent: `Cônjuge: ${spouse.nome}` });
        spBtn.addEventListener("click", () => openPersonDialog(spouse.id));
        pills.append(spBtn);
      }
      for (const childId of u.filhosIds || []) {
        const child = state.peopleById.get(childId);
        if (!child) continue;
        const cBtn = el("button", { type: "button", className: "person-pill", textContent: `Filho(a): ${child.nome}` });
        cBtn.addEventListener("click", () => openPersonDialog(child.id));
        pills.append(cBtn);
      }
      if (pills.childElementCount) section.append(pills);
      body.append(section);
    }
  }

  // Documentos / Relíquias vinculadas
  if (!p.vivo) {
    const docs = getDocsForPerson(p);
    if (docs.length) {
      const pills = el("div", { className: "linked-pills" });
      for (const d of docs) {
        const label = d.imagem ? `📜 ${d.titulo}` : `📄 ${d.titulo}`;
        if (d.imagem) {
          const btn = el("button", { type: "button", className: "person-pill", textContent: label });
          btn.addEventListener("click", () => {
            dialog.close();
            openRelicDialog(d.id);
          });
          pills.append(btn);
        } else if (d.urlFamilySearch) {
          pills.append(
            el("a", {
              className: "person-pill",
              href: d.urlFamilySearch,
              target: "_blank",
              rel: "noopener noreferrer",
              textContent: label,
            })
          );
        }
      }
      if (pills.childElementCount) {
        body.append(el("div", { className: "rel-section" }, [el("h3", { textContent: "Documentos & Relíquias" }), pills]));
      }
    }

    if (p.familySearchPid) {
      body.append(
        el("div", { className: "rel-section" }, [
          el("a", {
            className: "btn btn-secondary",
            href: `https://www.familysearch.org/pt/tree/person/details/${encodeURIComponent(p.familySearchPid)}`,
            target: "_blank",
            rel: "noopener noreferrer",
            textContent: `Ver perfil no FamilySearch (${p.familySearchPid}) ↗`,
          }),
        ])
      );
    }
  }

  if (!dialog.open) dialog.showModal();
}

/* ======================== MODAL: VISUALIZADOR DE RELÍQUIA ======================== */
function applyViewerTransform() {
  const img = document.getElementById("viewer-img");
  const { scale, rotate, x, y } = state.viewer;
  img.style.transform = `translate(${x}px, ${y}px) scale(${scale}) rotate(${rotate}deg)`;
  document.getElementById("zoom-readout").textContent = `${Math.round(scale * 100)}%`;
}

function resetViewerTransform() {
  state.viewer.scale = 1;
  state.viewer.rotate = 0;
  state.viewer.x = 0;
  state.viewer.y = 0;
  applyViewerTransform();
}

function openRelicDialog(docId) {
  const doc = state.docsById.get(docId);
  if (!doc || !doc.imagem) return;

  const dialog = document.getElementById("relic-dialog");
  document.getElementById("relic-type-badge").textContent = DOC_TYPE_LABELS[doc.tipo] || "Documento";
  document.getElementById("relic-dialog-title").textContent = doc.titulo;

  const img = document.getElementById("viewer-img");
  img.src = doc.imagem;
  img.alt = doc.titulo;
  resetViewerTransform();

  const meta = document.getElementById("relic-meta");
  meta.replaceChildren();
  const entries = [
    ["Data", formatDatePt({ data: doc.data }) || doc.data],
    ["Local", doc.local],
    ["Acervo", doc.colecao],
    ["Microfilme / Img", [doc.dgs ? `DGS ${doc.dgs}` : "", doc.imagemNumero ? `Img ${doc.imagemNumero}` : ""].filter(Boolean).join(" · ")],
  ];
  for (const [k, v] of entries) {
    if (!v) continue;
    meta.append(el("dt", { textContent: k }), el("dd", { textContent: v }));
  }

  document.getElementById("relic-notes").textContent = doc.transcricao || doc.destaque || "Manuscrito original preservado.";

  const peopleLinks = document.getElementById("relic-people-links");
  peopleLinks.replaceChildren();
  for (const p of getPeopleForDoc(doc.id)) {
    const btn = el("button", { type: "button", className: "person-pill", textContent: p.nome });
    btn.addEventListener("click", () => {
      dialog.close();
      openPersonDialog(p.id);
    });
    peopleLinks.append(btn);
  }

  const dl = document.getElementById("relic-download-btn");
  dl.href = doc.imagem;
  dl.setAttribute("download", doc.imagem.split("/").pop());

  const fs = document.getElementById("relic-fs-btn");
  if (doc.urlFamilySearch) {
    fs.href = doc.urlFamilySearch;
    fs.hidden = false;
  } else {
    fs.hidden = true;
  }

  if (!dialog.open) dialog.showModal();
}

function initRelicViewerControls() {
  const canvas = document.getElementById("viewer-canvas");
  document.getElementById("zoom-in").addEventListener("click", () => {
    state.viewer.scale = Math.min(5, state.viewer.scale + 0.35);
    applyViewerTransform();
  });
  document.getElementById("zoom-out").addEventListener("click", () => {
    state.viewer.scale = Math.max(0.6, state.viewer.scale - 0.35);
    applyViewerTransform();
  });
  document.getElementById("zoom-reset").addEventListener("click", resetViewerTransform);
  document.getElementById("rotate-img").addEventListener("click", () => {
    state.viewer.rotate = (state.viewer.rotate + 90) % 360;
    applyViewerTransform();
  });

  canvas.addEventListener(
    "wheel",
    (ev) => {
      ev.preventDefault();
      const delta = ev.deltaY < 0 ? 0.2 : -0.2;
      state.viewer.scale = Math.min(5, Math.max(0.6, state.viewer.scale + delta));
      applyViewerTransform();
    },
    { passive: false }
  );

  canvas.addEventListener("pointerdown", (ev) => {
    state.viewer.dragging = true;
    state.viewer.startX = ev.clientX - state.viewer.x;
    state.viewer.startY = ev.clientY - state.viewer.y;
    canvas.setPointerCapture(ev.pointerId);
  });

  canvas.addEventListener("pointermove", (ev) => {
    if (!state.viewer.dragging) return;
    state.viewer.x = ev.clientX - state.viewer.startX;
    state.viewer.y = ev.clientY - state.viewer.startY;
    applyViewerTransform();
  });

  const stopDrag = () => {
    state.viewer.dragging = false;
  };
  canvas.addEventListener("pointerup", stopDrag);
  canvas.addEventListener("pointercancel", stopDrag);
}

/* ======================== CONTRIBUIÇÕES ======================== */
function collectContribution() {
  const form = document.getElementById("contribution-form");
  const feedback = document.getElementById("form-feedback");
  feedback.classList.remove("is-error");

  const fd = new FormData(form);
  const autor = String(fd.get("autor") || "").trim();
  const ramo = String(fd.get("ramo") || "").trim();
  const alvo = String(fd.get("alvo") || "").trim();
  const tipo = String(fd.get("tipo") || "").trim();
  const epoca = String(fd.get("epoca") || "").trim();
  const relato = String(fd.get("relato") || "").trim();

  if (!autor || !alvo || !relato) {
    feedback.textContent = "Preencha seu nome, o familiar/assunto e os detalhes para enviar.";
    feedback.classList.add("is-error");
    return null;
  }

  return {
    data: new Date().toISOString().slice(0, 10),
    autor,
    ramo,
    alvo,
    tipo,
    epoca: epoca || "Não informada",
    relato,
  };
}

function initContributionForm() {
  const feedback = document.getElementById("form-feedback");

  document.getElementById("btn-send-whatsapp").addEventListener("click", () => {
    const c = collectContribution();
    if (!c) return;
    const msg = [
      "🌳 *Contribuição para a Árvore da Família (Milagres-CE)*",
      `• *Enviado por:* ${c.autor}`,
      `• *Ramo:* ${c.ramo}`,
      `• *Familiar / Assunto:* ${c.alvo}`,
      `• *Tipo:* ${c.tipo}`,
      `• *Época:* ${c.epoca}`,
      "",
      `*Detalhes:*`,
      c.relato,
    ].join("\n");
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank", "noopener,noreferrer");
    feedback.textContent = "Mensagem formatada aberta no WhatsApp!";
  });

  document.getElementById("btn-send-github").addEventListener("click", () => {
    const c = collectContribution();
    if (!c) return;
    const title = `[Contribuição Familiar] ${c.alvo} — ${c.tipo}`;
    const body = [
      `### Contribuição enviada pelo site Raízes de Milagres`,
      `- **Autor:** ${c.autor}`,
      `- **Ramo:** ${c.ramo}`,
      `- **Familiar / Assunto:** ${c.alvo}`,
      `- **Tipo:** ${c.tipo}`,
      `- **Época aproximada:** ${c.epoca}`,
      "",
      `### Relato / Informação`,
      c.relato,
      "",
      "```json",
      JSON.stringify(c, null, 2),
      "```",
    ].join("\n");
    const url = `https://github.com/${REPO_OWNER}/${REPO_NAME}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
    window.open(url, "_blank", "noopener,noreferrer");
    feedback.textContent = "Abrindo formulário de contribuição no GitHub…";
  });

  document.getElementById("btn-copy-json").addEventListener("click", async () => {
    const c = collectContribution();
    if (!c) return;
    const text = JSON.stringify(c, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      feedback.textContent = "Contribuição copiada! Agora você pode colar no WhatsApp ou e-mail.";
    } catch {
      feedback.textContent = "Não foi possível copiar automaticamente — use o botão do WhatsApp.";
    }
  });
}

/* ======================== EVENTOS GERAIS ======================== */
function initDialogs() {
  for (const btn of document.querySelectorAll("[data-close-dialog]")) {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-close-dialog");
      document.getElementById(id)?.close();
    });
  }
  // Fallback de clique no backdrop para navegadores sem suporte a closedby="any"
  for (const dlg of document.querySelectorAll("dialog.modal")) {
    dlg.addEventListener("click", (ev) => {
      if (ev.target === dlg) dlg.close();
    });
  }
  for (const trigger of document.querySelectorAll("[data-open-relic]")) {
    trigger.addEventListener("click", () => openRelicDialog(trigger.getAttribute("data-open-relic")));
  }
}

function initTreeControls() {
  const pedigreePanel = document.getElementById("pedigree-panel");
  const genPanel = document.getElementById("generations-panel");

  for (const tab of document.querySelectorAll("[data-tree-view]")) {
    tab.addEventListener("click", () => {
      state.treeView = tab.getAttribute("data-tree-view");
      for (const t of document.querySelectorAll("[data-tree-view]")) {
        const active = t === tab;
        t.classList.toggle("is-active", active);
        t.setAttribute("aria-selected", String(active));
      }
      const showPedigree = state.treeView === "pedigree";
      pedigreePanel.hidden = !showPedigree;
      genPanel.hidden = showPedigree;
      if (showPedigree) requestAnimationFrame(drawPedigreeConnectors);
    });
  }

  for (const chip of document.querySelectorAll("[data-branch]")) {
    chip.addEventListener("click", () => {
      state.branch = chip.getAttribute("data-branch");
      for (const c of document.querySelectorAll("[data-branch]")) {
        c.classList.toggle("is-active", c === chip);
      }
      renderPedigree();
      renderGenerations();
    });
  }

  const searchInput = document.getElementById("search-input");
  searchInput.addEventListener("input", () => {
    state.query = searchInput.value.trim();
    renderPedigree();
    renderGenerations();
  });

  window.addEventListener("resize", () => {
    if (state.treeView === "pedigree") drawPedigreeConnectors();
  });
}

/* ======================== BOOTSTRAP ======================== */
async function init() {
  initTheme();
  initDialogs();
  initRelicViewerControls();
  initTreeControls();
  initContributionForm();

  try {
    const res = await fetch("./data/familia.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.data = await res.json();

    for (const p of state.data.pessoas) state.peopleById.set(p.id, p);
    for (const d of state.data.documentos) state.docsById.set(d.id, d);
    state.unions = state.data.unions || state.data.unioes || [];

    renderStats();
    renderPedigree();
    renderGenerations();
    renderRelics();
    renderTimeline();
    renderMemories();
  } catch (err) {
    document.getElementById("pedigree-columns").textContent =
      `Erro ao carregar os dados genealógicos (${err.message}). Abra via servidor web ou GitHub Pages.`;
  }
}

init();
