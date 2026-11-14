/*
 * OCPP Server Cards
 * Deux cards Lovelace pour l'add-on Home Assistant « OCPP Backoffice Server » :
 *   - custom:ocpp-charger-card  : afficher et piloter un connecteur de borne
 *   - custom:ocpp-vehicle-card  : afficher les données d'un véhicule
 * Les entités sont celles que l'add-on publie par MQTT Discovery. Il suffit de
 * donner l'entité principale ; les autres sont retrouvées par leur identifiant
 * ou leur nom, et chacune peut être remplacée dans la clé `entities`.
 */
const VERSION = "0.3.1";

/* Statuts OCPP 1.6 d'un connecteur. `key` : nom de la couleur dans l'option
 * `colors`. `step` : position sur la frise Disponible > Branchée > En charge >
 * Terminée (-1 : hors frise). `gray` : image en niveaux de gris. */
const STATUS = {
  Available: { key: "available", label: "Disponible", step: 0, title: "Prête à charger", hint: "Aucun véhicule branché" },
  Preparing: { key: "preparing", label: "Véhicule branché", step: 1, title: "Véhicule branché", hint: "En attente de démarrage" },
  Charging: { key: "charging", label: "En charge", step: 2 },
  SuspendedEV: { key: "suspended", label: "En pause", step: 2, title: "En pause", hint: "Le véhicule a interrompu la charge" },
  SuspendedEVSE: { key: "suspended", label: "En pause", step: 2, title: "En pause", hint: "La borne a interrompu la charge" },
  Finishing: { key: "finishing", label: "Charge terminée", step: 3, title: "Charge terminée", hint: "Vous pouvez débrancher le câble" },
  Reserved: { key: "reserved", label: "Réservée", step: -1, title: "Réservée", hint: "En attente du véhicule prévu" },
  Unavailable: { key: "unavailable", label: "Hors service", step: -1, gray: true, title: "Hors service", hint: "Borne mise hors service" },
  Faulted: { key: "faulted", label: "Défaut", step: -1, title: "Défaut", hint: "Vérifiez la borne" },
};
const OFFLINE = { key: "offline", label: "Hors ligne", step: -1, gray: true, title: "Hors ligne", hint: "Dernières valeurs connues" };
const UNKNOWN_STATUS = { key: "unknown", label: "Inconnu", step: -1, gray: true, title: "Statut inconnu", hint: "" };
const SESSION_STATUSES = ["Charging", "SuspendedEV", "SuspendedEVSE", "Finishing"];
const RUNNING_STATUSES = ["Charging", "SuspendedEV", "SuspendedEVSE"];
const STEPS = ["Disponible", "Branchée", "En charge", "Terminée"];
const NA = "n/d";

/* Couleurs par défaut, remplaçables par l'option `colors`. */
const CHARGER_COLORS = {
  available: "#2e7d32",
  preparing: "#c25e00",
  charging: "#1565c0",
  suspended: "#c25e00",
  finishing: "#00796b",
  reserved: "#6a1b9a",
  unavailable: "#616161",
  faulted: "#c62828",
  offline: "#616161",
  unknown: "#616161",
};
const VEHICLE_COLORS = { charging: "#1565c0", idle: "#616161", battery: "#2e7d32" };

/* Blocs masquables (option `hide`) et leur libellé dans l'éditeur visuel. */
const CHARGER_BLOCKS = {
  online: "Indicateur en ligne",
  image: "Image de la borne",
  graph: "Graphique de puissance",
  steps: "Frise des étapes",
  stats: "Chiffres (session ou dernière charge)",
  vehicle: "Choix du véhicule",
  action: "Bouton démarrer / arrêter",
  footer: "Pied de card (compteur, charge précédente)",
};
const VEHICLE_BLOCKS = {
  status: "Pastille en charge",
  session: "Charge en cours",
  efficiency: "Consommation et coût aux 100 km",
  last: "Dernière charge",
  distance: "Distance et odomètre",
  month: "Cumuls du mois",
};
const COLOR_LABELS = {
  available: "Disponible",
  preparing: "Véhicule branché",
  charging: "En charge",
  suspended: "En pause",
  finishing: "Charge terminée",
  reserved: "Réservée",
  unavailable: "Hors service",
  faulted: "Défaut",
  offline: "Hors ligne",
  idle: "Pas en charge",
  battery: "Barre de batterie",
};

/* Image par défaut : une borne murale générique, dessinée ici (aucune marque).
 * Son voyant (#34c759) est remplacé par la couleur du statut. Une image
 * personnalisée (option `image`) est recolorée par rotation de teinte à partir
 * de LED_HUE, la teinte de ce vert : partez d'un visuel à voyant vert. */
const LED_HUE = 135;
const CHARGER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 176">
  <rect x="14" y="6" width="92" height="156" rx="20" fill="#f2f3f5" stroke="#b4b9c1" stroke-width="2"/>
  <rect x="25" y="17" width="70" height="134" rx="12" fill="#e2e5ea"/>
  <rect x="54" y="30" width="12" height="50" rx="6" fill="#34c759"/>
  <circle cx="60" cy="116" r="23" fill="#2b2f36" stroke="#34c759" stroke-width="4"/>
  <circle cx="51" cy="109" r="3.5" fill="#8a919c"/><circle cx="69" cy="109" r="3.5" fill="#8a919c"/>
  <circle cx="45" cy="119" r="3.5" fill="#8a919c"/><circle cx="60" cy="119" r="3.5" fill="#8a919c"/><circle cx="75" cy="119" r="3.5" fill="#8a919c"/>
  <circle cx="53" cy="129" r="3.5" fill="#8a919c"/><circle cx="67" cy="129" r="3.5" fill="#8a919c"/>
</svg>`;

const DEFAULT_GRAPH_HOURS = 24;
const HISTORY_REFRESH_MS = 5 * 60 * 1000;

const norm = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* Couleur donnée par l'utilisateur : chaîne CSS ou [r, g, b] (sélecteur de
 * couleur de l'éditeur visuel). Les caractères autorisés sont restreints pour
 * qu'une valeur ne puisse pas sortir de l'attribut style. */
function cssColor(value, fallback) {
  if (Array.isArray(value) && value.length >= 3 && value.every((n) => Number.isFinite(Number(n)))) {
    return `rgb(${value.slice(0, 3).map((n) => Math.round(Number(n))).join(", ")})`;
  }
  if (typeof value === "string" && /^[#a-zA-Z0-9(),.%\s-]{1,64}$/.test(value.trim())) return value.trim();
  return fallback;
}

/* Teinte et saturation d'une couleur #rgb, #rrggbb ou rgb(), pour recolorer
 * une image personnalisée. null si la couleur n'est pas lisible ainsi. */
function hueOf(css) {
  let r, g, b;
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(css);
  if (m) {
    const h = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1];
    [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  } else if ((m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(css))) {
    [r, g, b] = [m[1], m[2], m[3]].map(Number);
  } else {
    return null;
  }
  [r, g, b] = [r / 255, g / 255, b / 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d !== 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  return { h: (h + 360) % 360, s };
}

function num(st) {
  if (!st) return null;
  const v = parseFloat(st.state);
  return Number.isFinite(v) ? v : null;
}
const unitOf = (st) => (st && st.attributes && st.attributes.unit_of_measurement) || "";

function energyKwh(st) {
  const v = num(st);
  if (v === null) return null;
  const u = unitOf(st);
  if (u === "Wh") return v / 1000;
  if (u === "MWh") return v * 1000;
  return v;
}
const powerFactor = (st) => (unitOf(st) === "kW" ? 1 : 1 / 1000);
function powerKw(st) {
  const v = num(st);
  return v === null ? null : v * powerFactor(st);
}
function minutes(st) {
  const v = num(st);
  if (v === null) return null;
  const u = unitOf(st);
  if (u === "h") return v * 60;
  if (u === "s") return v / 60;
  if (u === "d") return v * 1440;
  return v;
}
function fmt(v, digits, lang) {
  if (v === null || v === undefined) return NA;
  return new Intl.NumberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
}
function fmtDuration(min) {
  if (min === null) return NA;
  const total = Math.round(min);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, "0")}` : `${m} min`;
}
function fmtTime(date, lang) {
  return new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit" }).format(date);
}
function parseDate(st) {
  if (!st) return null;
  const d = new Date(st.state);
  return Number.isNaN(d.getTime()) ? null : d;
}
function currency(st) {
  const u = unitOf(st);
  return u === "EUR" || u === "" ? "€" : u;
}

/* Schéma de l'éditeur visuel commun aux deux cards : blocs masquables et
 * couleurs (repliées dans une section). */
function optionSchema(blocks, colorKeys) {
  return [
    {
      name: "hide",
      selector: {
        select: { multiple: true, mode: "list", options: Object.entries(blocks).map(([value, label]) => ({ value, label })) },
      },
    },
    {
      name: "colors",
      type: "expandable",
      title: "Couleurs",
      schema: colorKeys.map((name) => ({ name, selector: { color_rgb: {} } })),
    },
  ];
}

const BASE_STYLE = `
  :host { display: block; }
  ha-card { padding: 16px; display: flex; flex-direction: column; gap: 16px; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
  .title { font-size: 18px; font-weight: 500; line-height: 1.3; }
  .sub, .muted { color: var(--secondary-text-color); }
  .sub { font-size: 12px; }
  .chip { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 500; letter-spacing: 0.4px;
          text-transform: uppercase; border: 1px solid var(--accent); border-radius: 999px; padding: 4px 10px; white-space: nowrap; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--accent); flex: none; }
  .grid { display: grid; gap: 10px; }
  .g2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .g3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .g4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .tile { background: var(--secondary-background-color); border: 0; border-radius: 10px; padding: 12px; margin: 0;
          display: flex; flex-direction: column; gap: 4px; text-align: left; font: inherit; color: inherit; cursor: pointer; min-height: 44px; }
  .tile:focus-visible, .action:focus-visible, .graph:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  .label { font-size: 11px; color: var(--secondary-text-color); }
  .value { font-size: 20px; font-weight: 500; line-height: 1.2; }
  .value.big { font-size: 30px; font-weight: 700; }
  .unit { font-size: 12px; font-weight: 400; color: var(--secondary-text-color); }
  .section { display: flex; flex-direction: column; gap: 8px; }
  .row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; font-size: 12px; }
  .foot { border-top: 1px solid var(--divider-color); padding-top: 12px; }
  .warn { color: var(--error-color); font-size: 13px; }
`;

class OcppBaseCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._sig = null;
    this._ids = {};
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    this._resolve();
    this._onHass();
    const sig = this._signature();
    if (sig !== this._sig) {
      this._sig = sig;
      this._render();
    }
  }

  getCardSize() {
    return 6;
  }

  _onHass() {}

  _hidden(block) {
    const hide = this._config.hide;
    return Array.isArray(hide) && hide.includes(block);
  }

  _color(key, defaults) {
    const colors = this._config.colors || {};
    return cssColor(colors[key], defaults[key]);
  }

  /* Les entités sont d'abord cherchées par identifiant (voir setConfig). Mais
   * Home Assistant garde l'identifiant d'origine d'une entité même si son nom
   * a changé depuis : pour celles qui manquent, on cherche donc, parmi les
   * entités du même appareil, celle dont le nom affiché se termine par le
   * libellé publié par l'add-on. Relancé seulement quand le registre change. */
  _resolve() {
    const registry = this._hass.entities;
    if (!registry || !this._labels) return;
    const size = Object.keys(registry).length;
    if (size === this._resolvedAt) return;
    this._resolvedAt = size;
    const main = registry[this._config.entity];
    if (!main || !main.device_id) return;
    const overrides = this._config.entities || {};
    let siblings = null;
    for (const [key, spec] of Object.entries(this._labels)) {
      if (overrides[key]) continue;
      if (this._ids[key] && this._hass.states[this._ids[key]]) continue;
      if (!siblings) siblings = Object.keys(registry).filter((id) => registry[id].device_id === main.device_id);
      const [domain, label] = spec;
      const want = norm(label);
      const hit = siblings.find((id) => {
        if (!id.startsWith(domain + ".")) return false;
        const st = this._hass.states[id];
        return !!st && norm(st.attributes.friendly_name).endsWith(want);
      });
      if (hit) this._ids[key] = hit;
    }
  }

  _st(key) {
    const id = this._ids[key];
    const st = id && this._hass ? this._hass.states[id] : undefined;
    if (!st || st.state === "unavailable" || st.state === "unknown") return undefined;
    return st;
  }

  _lang() {
    return (this._hass && this._hass.locale && this._hass.locale.language) || "fr";
  }

  _signature() {
    const parts = Object.values(this._ids).map((id) => {
      const st = this._hass.states[id];
      return st ? `${st.state}|${unitOf(st)}` : "-";
    });
    return parts.join(";") + ";" + this._lang();
  }

  _bind() {
    this.shadowRoot.querySelectorAll("[data-more]").forEach((el) => {
      el.addEventListener("click", () => {
        const entityId = this._ids[el.dataset.more];
        if (!entityId) return;
        this.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId } }));
      });
    });
  }

  _tile(key, label, value, unit, sub, big) {
    return `<button class="tile" data-more="${key}">
      <span class="label">${esc(label)}</span>
      <span class="value${big ? " big" : ""}">${esc(value)}${unit && value !== NA ? ` <span class="unit">${esc(unit)}</span>` : ""}</span>
      ${sub ? `<span class="label">${esc(sub)}</span>` : ""}
    </button>`;
  }
}

/* ------------------------------------------------------------------ borne */

class OcppChargerCard extends OcppBaseCard {
  static getConfigForm() {
    const labels = Object.assign({}, COLOR_LABELS, {
      entity: "Capteur de statut du connecteur",
      name: "Nom affiché",
      subtitle: "Sous-titre (modèle, emplacement)",
      image: "Image de la borne (URL, facultatif)",
      graph_hours: "Graphique hors charge : durée affichée (heures)",
      hide: "Blocs à masquer",
    });
    return {
      schema: [
        { name: "entity", required: true, selector: { entity: { domain: "sensor" } } },
        { name: "name", selector: { text: {} } },
        { name: "subtitle", selector: { text: {} } },
        { name: "image", selector: { text: {} } },
        { name: "graph_hours", selector: { number: { min: 1, max: 168, step: 1, mode: "box", unit_of_measurement: "h" } } },
        ...optionSchema(CHARGER_BLOCKS, ["available", "preparing", "charging", "suspended", "finishing", "reserved", "unavailable", "faulted", "offline"]),
      ],
      computeLabel: (s) => labels[s.name] || s.name,
    };
  }

  static getStubConfig(hass) {
    const entity = Object.keys(hass.states).find((id) => /^sensor\..+_connecteur_\d+_statut$/.test(id));
    return { entity: entity || "", name: "Borne maison" };
  }

  setConfig(config) {
    if (!config || !config.entity) throw new Error("Indiquez `entity` : le capteur de statut du connecteur.");
    this._config = config;
    const ids = { status: config.entity };
    const m = /^sensor\.(.+)_connecteur_(\d+)_statut$/.exec(config.entity);
    if (m) {
      const pre = `sensor.${m[1]}_connecteur_${m[2]}_`;
      Object.assign(ids, {
        power: pre + "puissance",
        current: pre + "courant",
        voltage: pre + "tension",
        sessionEnergy: pre + "energie_session",
        sessionCost: pre + "cout_session",
        duration: pre + "duree_de_charge",
        start: pre + "debut_de_session",
        lastEnergy: pre + "derniere_charge_energie",
        lastCost: pre + "derniere_charge_cout",
        total: pre + "energie_totale",
        control: `switch.${m[1]}_connecteur_${m[2]}_autoriser_la_charge`,
        online: `binary_sensor.${m[1]}_en_ligne`,
        vehicle: `select.${m[1]}_connecteur_${m[2]}_vehicule`,
      });
    }
    this._ids = Object.assign(ids, config.entities || {});
    const c = `connecteur ${m ? m[2] : 1} `;
    this._labels = {
      power: ["sensor", c + "puissance"],
      current: ["sensor", c + "courant"],
      voltage: ["sensor", c + "tension"],
      sessionEnergy: ["sensor", c + "énergie session"],
      sessionCost: ["sensor", c + "coût session"],
      duration: ["sensor", c + "durée de charge"],
      start: ["sensor", c + "début de session"],
      lastEnergy: ["sensor", c + "dernière charge énergie"],
      lastCost: ["sensor", c + "dernière charge coût"],
      total: ["sensor", c + "énergie totale"],
      control: ["switch", c + "autoriser la charge"],
      online: ["binary_sensor", "en ligne"],
      vehicle: ["select", c + "véhicule"],
    };
    const hours = Number(config.graph_hours);
    this._graphHours = Number.isFinite(hours) && hours > 0 ? Math.min(hours, 168) : DEFAULT_GRAPH_HOURS;
    this._hist = null;
    this._resolvedAt = null;
    this._sig = null;
    if (this._hass) this.hass = this._hass;
  }

  /* --- état courant ------------------------------------------------------ */

  _state() {
    const statusSt = this._st("status");
    const onlineSt = this._st("online");
    const offline = onlineSt ? onlineSt.state !== "on" : false;
    const status = statusSt ? statusSt.state : null;
    const meta = offline ? OFFLINE : STATUS[status] || UNKNOWN_STATUS;
    const inSession = !offline && SESSION_STATUSES.includes(status);
    return { onlineSt, offline, status, meta, inSession };
  }

  /* --- graphique de puissance -------------------------------------------- */

  /* Période affichée : depuis le début de la session pendant une charge,
   * sinon les `graph_hours` dernières heures. `key` change quand il faut
   * recharger l'historique (nouvelle session, passage charge / hors charge). */
  _graphWindow(inSession) {
    const now = Date.now();
    if (inSession) {
      const start = parseDate(this._st("start"));
      if (start && start.getTime() < now) return { key: `s|${start.getTime()}`, from: start.getTime(), session: true };
      const dur = minutes(this._st("duration"));
      if (dur !== null && dur > 0) {
        const from = now - dur * 60000;
        return { key: `s|${Math.round(from / 60000)}`, from, session: true };
      }
    }
    return { key: `h|${this._graphHours}`, from: now - this._graphHours * 3600000, session: false };
  }

  _onHass() {
    if (this._hidden("graph") || !this._ids.power || !this._hass.states[this._ids.power]) return;
    const { inSession } = this._state();
    const win = this._graphWindow(inSession);
    const hist = this._hist;
    if (!hist || hist.key !== win.key || (!hist.loading && Date.now() - hist.at > HISTORY_REFRESH_MS)) {
      this._loadHistory(win);
      return;
    }
    // Entre deux chargements, la valeur courante complète la courbe.
    if (hist.pts) {
      const st = this._hass.states[this._ids.power];
      const v = num(st);
      const t = new Date(st.last_updated).getTime();
      const last = hist.pts[hist.pts.length - 1];
      if (v !== null && Number.isFinite(t) && (!last || t > last[0])) hist.pts.push([t, v * powerFactor(st)]);
    }
  }

  async _loadHistory(win) {
    const id = this._ids.power;
    const previous = this._hist && this._hist.key === win.key ? this._hist.pts : null;
    const hist = { key: win.key, at: Date.now(), loading: true, pts: previous, error: false };
    this._hist = hist;
    try {
      const res = await this._hass.callWS({
        type: "history/history_during_period",
        start_time: new Date(win.from).toISOString(),
        entity_ids: [id],
        minimal_response: true,
        no_attributes: true,
        significant_changes_only: false,
      });
      const factor = powerFactor(this._hass.states[id]);
      hist.pts = ((res && res[id]) || [])
        .map((row) => [Number(row.lu ?? row.lc) * 1000, parseFloat(row.s) * factor])
        .filter(([t, v]) => Number.isFinite(t) && Number.isFinite(v))
        .sort((a, b) => a[0] - b[0]);
    } catch (err) {
      hist.error = true;
      if (!hist.pts) hist.pts = [];
    }
    hist.loading = false;
    hist.at = Date.now();
    if (this._hist === hist) this._render();
  }

  _graph(color, inSession, lang) {
    if (this._hidden("graph") || !this._ids.power || !this._hass.states[this._ids.power]) return "";
    const win = this._graphWindow(inSession);
    const hist = this._hist && this._hist.key === win.key ? this._hist : null;
    const now = Date.now();
    const from = win.from;
    const span = Math.max(now - from, 60000);
    const caption = win.session ? `Puissance depuis ${fmtTime(new Date(from), lang)}` : `Puissance sur ${this._graphHours} h`;

    let body;
    let peak = null;
    if (!hist || !hist.pts) {
      body = `<div class="gmsg">Chargement…</div>`;
    } else {
      // Valeur juste avant la période, puis les relevés de la période.
      let before = null;
      const series = [];
      for (const [t, v] of hist.pts) {
        if (t <= from) before = v;
        else if (t <= now) series.push([t, v]);
      }
      if (before !== null) series.unshift([from, before]);
      if (!series.length) {
        body = `<div class="gmsg">${hist.error ? "Historique indisponible" : "Aucune donnée"}</div>`;
      } else {
        peak = Math.max(...series.map((p) => p[1]));
        const W = 300;
        const H = 100;
        const vmax = Math.max(peak * 1.1, 1);
        const x = (t) => (((t - from) / span) * W).toFixed(1);
        const y = (v) => (H - (Math.max(v, 0) / vmax) * (H - 4)).toFixed(1);
        let d = `M${x(series[0][0])} ${y(series[0][1])}`;
        for (let i = 1; i < series.length; i++) d += ` H${x(series[i][0])} V${y(series[i][1])}`;
        d += ` H${W}`;
        const area = `${d} V${H} H${x(series[0][0])} Z`;
        const empty = peak <= 0 && !win.session ? `<div class="gmsg">Aucune charge sur ${this._graphHours} h</div>` : "";
        body = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
            <path d="${area}" fill="${color}" fill-opacity="0.18" stroke="none"/>
            <path d="${d}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
          </svg>${empty}`;
      }
    }
    const peakText = peak !== null && peak > 0 ? `max ${fmt(peak, 1, lang)} kW` : "";
    const aria = `${caption}${peakText ? ", " + peakText : ""}`;
    return `<button class="graph" data-more="power" aria-label="${esc(aria)}">
      <span class="row"><span>${esc(caption)}</span><span>${esc(peakText)}</span></span>
      <span class="gbox">${body}</span>
      <span class="row"><span>${esc(win.session ? fmtTime(new Date(from), lang) : `il y a ${this._graphHours} h`)}</span><span>maintenant</span></span>
    </button>`;
  }

  /* --- image ------------------------------------------------------------- */

  _image(meta, color) {
    if (this._config.image) {
      let filter = "none";
      if (meta.gray) filter = "grayscale(1) opacity(0.7)";
      else {
        const target = hueOf(color);
        if (target && target.s > 0.15) filter = `hue-rotate(${Math.round(target.h - LED_HUE)}deg)`;
      }
      return `<img src="${esc(this._config.image)}" alt="" style="filter: ${filter}">`;
    }
    // Image par défaut : le voyant est dessiné directement dans la couleur.
    const led = meta.gray ? "#9e9e9e" : color;
    const src = "data:image/svg+xml," + encodeURIComponent(CHARGER_SVG.replace(/#34c759/g, led));
    return `<img src="${src}" alt="">`;
  }

  /* --- rendu ------------------------------------------------------------- */

  _render() {
    const lang = this._lang();
    const cfg = this._config;
    const { onlineSt, offline, status, meta, inSession } = this._state();
    const color = this._color(meta.key, CHARGER_COLORS);

    let figure;
    if (!offline && status === "Charging") {
      const details = [];
      const a = num(this._st("current"));
      const v = num(this._st("voltage"));
      if (a !== null) details.push(`${fmt(a, 0, lang)} A`);
      if (v !== null) details.push(`${fmt(v, 0, lang)} V`);
      figure = `<div class="power"><span class="powerval">${esc(fmt(powerKw(this._st("power")), 1, lang))}</span><span class="powerunit">kW</span></div>
        <div class="hint">${esc(details.join(" · "))}</div>`;
    } else {
      figure = `<div class="state">${esc(meta.title)}</div><div class="hint">${esc(meta.hint)}</div>`;
    }

    let steps = "";
    if (!this._hidden("steps")) {
      steps = `<div class="steps">${STEPS.map((label, i) => {
        const cls = i === meta.step ? "step now" : i < meta.step ? "step done" : "step";
        return `<div class="${cls}"><span class="bar"></span><span>${esc(label)}</span></div>`;
      }).join("")}</div>`;
    }

    let stats = "";
    if (!this._hidden("stats")) {
      if (inSession) {
        const startDate = parseDate(this._st("start"));
        const since = startDate ? "depuis " + fmtTime(startDate, lang) : "";
        stats = `<div class="grid g3">
          ${this._tile("sessionEnergy", "Énergie", fmt(energyKwh(this._st("sessionEnergy")), 1, lang), "kWh")}
          ${this._tile("sessionCost", "Coût", fmt(num(this._st("sessionCost")), 2, lang), currency(this._st("sessionCost")))}
          ${this._tile("duration", "Durée", fmtDuration(minutes(this._st("duration"))), "", since)}
        </div>`;
      } else {
        stats = `<div class="section"><div class="sub">Dernière charge</div><div class="grid g3">
          ${this._tile("lastEnergy", "Énergie", fmt(energyKwh(this._st("lastEnergy")), 1, lang), "kWh")}
          ${this._tile("lastCost", "Coût", fmt(num(this._st("lastCost")), 2, lang), currency(this._st("lastCost")))}
          ${this._tile("total", "Compteur", fmt(energyKwh(this._st("total")), 0, lang), "kWh")}
        </div></div>`;
      }
    }

    let action = "";
    const hasControl = this._ids.control && this._hass.states[this._ids.control];
    if (!this._hidden("action") && hasControl && !offline) {
      if (RUNNING_STATUSES.includes(status)) {
        action = `<button class="action primary" data-service="turn_off"><ha-icon icon="mdi:stop"></ha-icon><span>Arrêter la charge</span></button>`;
      } else if (status === "Preparing") {
        action = `<button class="action primary" data-service="turn_on"><ha-icon icon="mdi:play"></ha-icon><span>Démarrer la charge</span></button>`;
      } else if (status === "Available") {
        action = `<button class="action" disabled>Branchez le câble pour démarrer</button>`;
      }
    }

    let picker = "";
    const vehSt = this._ids.vehicle ? this._hass.states[this._ids.vehicle] : undefined;
    if (!this._hidden("vehicle") && vehSt && vehSt.state !== "unavailable" && Array.isArray(vehSt.attributes.options)) {
      // Pendant une session le serveur impose le véhicule de la session.
      const locked = offline || RUNNING_STATUSES.includes(status);
      const opts = vehSt.attributes.options
        .map((o) => `<option value="${esc(o)}"${o === vehSt.state ? " selected" : ""}>${esc(o)}</option>`)
        .join("");
      picker = `<div class="section">
        <label class="sub" for="vehicle">${locked ? "Véhicule en charge" : "Véhicule pour la prochaine charge"}</label>
        <select id="vehicle"${locked ? " disabled" : ""}>${opts}</select>
      </div>`;
    }

    const foot =
      inSession && !this._hidden("footer")
        ? `<div class="row foot muted"><span>Compteur : ${esc(fmt(energyKwh(this._st("total")), 0, lang))} kWh</span>
          <span>Précédente : ${esc(fmt(energyKwh(this._st("lastEnergy")), 1, lang))} kWh · ${esc(fmt(num(this._st("lastCost")), 2, lang))} ${esc(currency(this._st("lastCost")))}</span></div>`
        : "";

    const online =
      onlineSt && !this._hidden("online")
        ? `<div class="online"><span class="dot" style="background: ${offline ? "#9e9e9e" : "#43a047"}"></span>${offline ? "Hors ligne" : "En ligne"}</div>`
        : "";
    const missing = this._hass.states[this._ids.status] ? "" : `<div class="warn">Entité introuvable : ${esc(this._ids.status)}</div>`;

    this.shadowRoot.innerHTML = `<style>${BASE_STYLE}
      /* Zone du haut toujours sur une ligne : image, libellé et graphique se
         réduisent avec la largeur de la card (requêtes de conteneur plus bas). */
      ha-card { container-type: inline-size; container-name: ocpp; }
      .hero { display: flex; flex-wrap: nowrap; gap: 24px; align-items: center; }
      .main { display: flex; gap: 20px; align-items: center; flex: 0 1 auto; min-width: 0; }
      .main img { width: 104px; height: 152px; object-fit: contain; flex: none; }
      .txt { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; min-width: 0; overflow-wrap: anywhere; }
      .power { display: flex; align-items: baseline; gap: 6px; }
      .powerval { font-size: 52px; font-weight: 700; line-height: 1; }
      .powerunit { font-size: 20px; color: var(--secondary-text-color); }
      .state { font-size: 28px; font-weight: 700; line-height: 1.15; }
      .hint { font-size: 14px; color: var(--secondary-text-color); min-height: 1em; }
      .graph { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 6px; padding: 12px; margin: 0;
               border: 0; border-radius: 10px; background: var(--secondary-background-color); color: var(--secondary-text-color);
               font: inherit; text-align: left; cursor: pointer; }
      .graph .row { font-size: 11px; }
      .gbox { position: relative; display: block; height: 100px; }
      .gbox svg { display: block; width: 100%; height: 100%; }
      .gmsg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 12px; text-align: center; }
      /* Card moyenne (tablette en colonne, petit écran mural) : tout se réduit,
         le graphique perd ses légendes. */
      @container ocpp (max-width: 560px) {
        .hero { gap: 12px; }
        .main { gap: 12px; }
        .main img { width: 64px; height: 94px; }
        .txt { gap: 4px; }
        .chip { font-size: 10px; padding: 2px 8px; gap: 4px; }
        .powerval { font-size: 34px; }
        .powerunit { font-size: 14px; }
        .state { font-size: 19px; }
        .hint { font-size: 12px; }
        .graph { padding: 6px; gap: 0; min-width: 36%; }
        .graph .row { display: none; }
        .gbox { height: 72px; }
        .gmsg { font-size: 10px; }
      }
      /* Très petite card : encore plus compact, l'indication sous le statut
         disparaît pendant la charge comme au repos. */
      @container ocpp (max-width: 380px) {
        .hero, .main { gap: 8px; }
        .main img { width: 44px; height: 66px; }
        .powerval { font-size: 26px; }
        .powerunit { font-size: 12px; }
        .state { font-size: 16px; }
        .hint { display: none; }
        .gbox { height: 56px; }
        .grid { gap: 6px; }
        .tile { padding: 8px; }
        .value { font-size: 16px; white-space: nowrap; }
        .steps { font-size: 10px; gap: 4px; }
      }
      .steps { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; font-size: 11px; text-align: center; color: var(--secondary-text-color); }
      .step { display: flex; flex-direction: column; gap: 6px; }
      .bar { height: 4px; border-radius: 2px; background: var(--divider-color); }
      .step.done .bar { background: var(--secondary-text-color); }
      .step.now { color: var(--primary-text-color); font-weight: 500; }
      .step.now .bar { background: var(--accent); }
      .action { height: 48px; border: 1px solid var(--divider-color); border-radius: 10px; background: var(--secondary-background-color);
                color: var(--secondary-text-color); font: inherit; font-size: 15px; font-weight: 500;
                display: flex; align-items: center; justify-content: center; gap: 8px; }
      .action.primary { border: 0; background: var(--accent); color: #fff; cursor: pointer; }
      select { height: 48px; border: 1px solid var(--divider-color); border-radius: 10px; padding: 0 12px;
               background: var(--secondary-background-color); color: var(--primary-text-color); font: inherit; font-size: 15px; }
      select:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
      .online { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--secondary-text-color); white-space: nowrap; }
    </style>
    <ha-card style="--accent: ${color}">
      <div class="head">
        <div><div class="title">${esc(cfg.name || "Borne")}</div>${cfg.subtitle ? `<div class="sub">${esc(cfg.subtitle)}</div>` : ""}</div>
        ${online}
      </div>
      ${missing}
      <div class="hero">
        <div class="main">
          ${this._hidden("image") ? "" : this._image(meta, color)}
          <div class="txt">
            <div class="chip"><span class="dot"></span>${esc(meta.label)}</div>
            ${figure}
          </div>
        </div>
        ${this._graph(color, inSession, lang)}
      </div>
      ${steps}
      ${stats}
      ${picker}
      ${action}
      ${foot}
    </ha-card>`;

    this._bind();
    const sel = this.shadowRoot.querySelector("#vehicle");
    if (sel) {
      sel.addEventListener("change", () => {
        this._hass.callService("select", "select_option", { entity_id: this._ids.vehicle, option: sel.value });
      });
    }
    const btn = this.shadowRoot.querySelector("[data-service]");
    if (btn) {
      btn.addEventListener("click", () => {
        this._hass.callService("switch", btn.dataset.service, { entity_id: this._ids.control });
      });
    }
  }
}

/* ---------------------------------------------------------------- voiture */

class OcppVehicleCard extends OcppBaseCard {
  static getConfigForm() {
    const labels = Object.assign({}, COLOR_LABELS, {
      entity: "Capteur « En charge » du véhicule",
      name: "Nom affiché",
      hide: "Blocs à masquer",
    });
    return {
      schema: [
        { name: "entity", required: true, selector: { entity: { domain: "binary_sensor" } } },
        { name: "name", selector: { text: {} } },
        ...optionSchema(VEHICLE_BLOCKS, ["charging", "idle", "battery"]),
      ],
      computeLabel: (s) => labels[s.name] || s.name,
    };
  }

  static getStubConfig(hass) {
    const entity = Object.keys(hass.states).find(
      (id) => /^binary_sensor\..+_en_charge$/.test(id) && hass.states[id.replace("binary_sensor.", "sensor.") + "_sur"]
    );
    return { entity: entity || "" };
  }

  setConfig(config) {
    if (!config || !config.entity) throw new Error("Indiquez `entity` : le capteur « En charge » du véhicule.");
    this._config = config;
    const ids = { charging: config.entity };
    const m = /^binary_sensor\.(.+)_en_charge$/.exec(config.entity);
    if (m) {
      const pre = `sensor.${m[1]}_`;
      Object.assign(ids, {
        chargingAt: pre + "en_charge_sur",
        sessionEnergy: pre + "energie_session",
        sessionCost: pre + "cout_session",
        duration: pre + "duree_de_charge",
        consumption: pre + "consommation_estimee",
        cost100: pre + "cout_aux_100_km",
        pct: pre + "derniere_charge_part_de_batterie",
        lastEnergy: pre + "derniere_charge_energie",
        lastCost: pre + "derniere_charge_cout",
        lastCharger: pre + "derniere_charge_borne",
        odometer: pre + "odometre_derniere_charge",
        kmSince: pre + "km_depuis_la_charge_precedente",
        capacity: pre + "capacite_batterie",
        monthCount: pre + "charges_du_mois",
        monthEnergy: pre + "energie_du_mois",
        monthCost: pre + "cout_du_mois",
        monthKm: pre + "distance_du_mois",
      });
    }
    this._ids = Object.assign(ids, config.entities || {});
    this._labels = {
      chargingAt: ["sensor", "en charge sur"],
      sessionEnergy: ["sensor", "énergie session"],
      sessionCost: ["sensor", "coût session"],
      duration: ["sensor", "durée de charge"],
      consumption: ["sensor", "consommation estimée"],
      cost100: ["sensor", "coût aux 100 km"],
      pct: ["sensor", "dernière charge part de batterie"],
      lastEnergy: ["sensor", "dernière charge énergie"],
      lastCost: ["sensor", "dernière charge coût"],
      lastCharger: ["sensor", "dernière charge borne"],
      odometer: ["sensor", "odomètre (dernière charge)"],
      kmSince: ["sensor", "km depuis la charge précédente"],
      capacity: ["sensor", "capacité batterie"],
      monthCount: ["sensor", "charges du mois"],
      monthEnergy: ["sensor", "énergie du mois"],
      monthCost: ["sensor", "coût du mois"],
      monthKm: ["sensor", "distance du mois"],
    };
    this._resolvedAt = null;
    this._sig = null;
    if (this._hass) this.hass = this._hass;
  }

  _render() {
    const lang = this._lang();
    const chargingSt = this._hass.states[this._ids.charging];
    const charging = !!chargingSt && chargingSt.state === "on";
    const accent = this._color(charging ? "charging" : "idle", VEHICLE_COLORS);
    const battery = this._color("battery", VEHICLE_COLORS);

    let name = this._config.name;
    if (!name && chargingSt && chargingSt.attributes.friendly_name) {
      name = chargingSt.attributes.friendly_name.replace(/\s*En charge$/i, "");
    }

    const capacity = num(this._st("capacity"));
    const odometer = num(this._st("odometer"));
    const facts = [];
    if (capacity !== null) facts.push(`Batterie ${fmt(capacity, 0, lang)} kWh`);
    if (odometer !== null) facts.push(`${fmt(odometer, 0, lang)} km`);

    let session = "";
    if (charging && !this._hidden("session")) {
      const at = this._st("chargingAt");
      session = `<div class="section"><div class="sub">Charge en cours${at ? " · " + esc(at.state) : ""}</div><div class="grid g3">
        ${this._tile("sessionEnergy", "Énergie", fmt(energyKwh(this._st("sessionEnergy")), 1, lang), "kWh")}
        ${this._tile("sessionCost", "Coût", fmt(num(this._st("sessionCost")), 2, lang), currency(this._st("sessionCost")))}
        ${this._tile("duration", "Durée", fmtDuration(minutes(this._st("duration"))), "")}
      </div></div>`;
    }

    const efficiency = this._hidden("efficiency")
      ? ""
      : `<div class="grid g2">
        ${this._tile("consumption", "Consommation estimée", fmt(num(this._st("consumption")), 1, lang), "kWh / 100 km", "", true)}
        ${this._tile("cost100", "Coût estimé", fmt(num(this._st("cost100")), 2, lang), "€ / 100 km", "", true)}
      </div>`;

    let last = "";
    if (!this._hidden("last")) {
      const lastEnergy = energyKwh(this._st("lastEnergy"));
      const lastCost = num(this._st("lastCost"));
      const pct = num(this._st("pct"));
      const lastCharger = this._st("lastCharger");
      const width = pct === null ? 0 : Math.max(0, Math.min(100, pct));
      const pctText =
        pct === null
          ? `${fmt(lastEnergy, 1, lang)} kWh`
          : `+${fmt(pct, 0, lang)} % de batterie (${fmt(lastEnergy, 1, lang)} kWh${capacity !== null ? ` sur ${fmt(capacity, 0, lang)}` : ""})`;
      last = `<div class="section">
        <div class="row"><span style="font-size: 13px">Dernière charge</span><span class="muted">${lastCharger ? esc(lastCharger.state) : ""}</span></div>
        <div class="track" role="img" aria-label="Part de batterie rechargée : ${pct === null ? "inconnue" : esc(fmt(pct, 0, lang)) + " %"}"><div class="fill" style="width: ${width}%"></div></div>
        <div class="row muted"><span>${esc(pctText)}</span><span>${esc(fmt(lastCost, 2, lang))} ${esc(currency(this._st("lastCost")))}</span></div>
      </div>`;
    }

    const distance = this._hidden("distance")
      ? ""
      : `<div class="grid g2">
        ${this._tile("kmSince", "Roulés avant la dernière charge", fmt(num(this._st("kmSince")), 0, lang), "km")}
        ${this._tile("odometer", "Odomètre (dernière charge)", fmt(odometer, 0, lang), "km")}
      </div>`;

    let month = "";
    if (!this._hidden("month") && ["monthCount", "monthEnergy", "monthCost", "monthKm"].some((k) => this._ids[k] && this._hass.states[this._ids[k]])) {
      const label = new Intl.DateTimeFormat(lang, { month: "long" }).format(new Date());
      const cell = (key, value, unit) =>
        `<button class="tile" data-more="${key}"><span class="value">${esc(value)}</span><span class="label">${esc(unit)}</span></button>`;
      month = `<div class="section"><div class="sub" style="text-transform: capitalize">${esc(label)}</div><div class="grid g4">
        ${cell("monthCount", fmt(num(this._st("monthCount")), 0, lang), "charges")}
        ${cell("monthEnergy", fmt(num(this._st("monthEnergy")), 1, lang), "kWh")}
        ${cell("monthCost", fmt(num(this._st("monthCost")), 2, lang), currency(this._st("monthCost")))}
        ${cell("monthKm", fmt(num(this._st("monthKm")), 0, lang), "km")}
      </div></div>`;
    }

    const chip = this._hidden("status") ? "" : `<div class="chip"><span class="dot"></span>${charging ? "En charge" : "Pas en charge"}</div>`;
    const missing = chargingSt ? "" : `<div class="warn">Entité introuvable : ${esc(this._ids.charging)}</div>`;

    this.shadowRoot.innerHTML = `<style>${BASE_STYLE}
      .who { display: flex; align-items: center; gap: 12px; min-width: 0; }
      .who ha-icon { --mdc-icon-size: 32px; flex: none; }
      .track { height: 12px; border-radius: 6px; background: var(--divider-color); overflow: hidden; }
      .fill { height: 100%; background: var(--battery); }
    </style>
    <ha-card style="--accent: ${accent}; --battery: ${battery}">
      <div class="head">
        <div class="who"><ha-icon icon="mdi:car-electric"></ha-icon>
          <div><div class="title">${esc(name || "Véhicule")}</div>${facts.length ? `<div class="sub">${esc(facts.join(" · "))}</div>` : ""}</div>
        </div>
        ${chip}
      </div>
      ${missing}
      ${session}
      ${efficiency}
      ${last}
      ${distance}
      ${month}
    </ha-card>`;
    this._bind();
  }
}

if (!customElements.get("ocpp-charger-card")) customElements.define("ocpp-charger-card", OcppChargerCard);
if (!customElements.get("ocpp-vehicle-card")) customElements.define("ocpp-vehicle-card", OcppVehicleCard);

window.customCards = window.customCards || [];
window.customCards.push(
  { type: "ocpp-charger-card", name: "OCPP : borne", description: "Afficher et piloter un connecteur de borne (OCPP Backoffice Server).", preview: true },
  { type: "ocpp-vehicle-card", name: "OCPP : véhicule", description: "Données de charge d'un véhicule (OCPP Backoffice Server).", preview: true }
);
console.info(`%c OCPP-SERVER-CARDS %c ${VERSION} `, "color: #fff; background: #1565c0", "color: #1565c0; background: #fff");
