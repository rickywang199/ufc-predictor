// Test-only HTML builders. The markup is trimmed from real ufcstats pages (captured Dec 2026).

type EventRow = { id: string; name: string; date: string; location: string };

export function listingPage(opts: { upcoming?: EventRow; completed: EventRow[] }): string {
    const row = (e: EventRow, trClass: string, linkStyle: string) => `
        <tr class="${trClass}">
          <td class="b-statistics__table-col">
            <i class="b-statistics__table-content">
              <a href="/event-details/${e.id}" class="b-link ${linkStyle}">
                ${e.name}
              </a>
              <span class="b-statistics__date">${e.date}</span>
            </i>
          </td>
          <td class="b-statistics__table-col b-statistics__table-col_style_big-top-padding">
            ${e.location}
          </td>
        </tr>`;
    return `<table class="b-statistics__table-events"><tbody>
        <tr class="b-statistics__table-row"><td class="b-statistics__table-col_type_clear"></td></tr>
        ${opts.upcoming ? row(opts.upcoming, "b-statistics__table-row_type_first", "b-link_style_white") : ""}
        ${opts.completed.map((e) => row(e, "b-statistics__table-row", "b-link_style_black")).join("")}
    </tbody></table>`;
}

export function eventPage(fightIds: string[], markup: "new" | "old" = "new"): string {
    const rows = fightIds.map((id) =>
        markup === "new"
            ? `<tr class="b-fight-details__table-row row-clickable" data-href="/fight-details/${id}"><td></td></tr>`
            : `<tr class="b-fight-details__table-row js-fight-details-click" data-link="http://www.ufcstats.com/fight-details/${id}"><td></td></tr>`
    );
    return `<table><tbody>${rows.join("")}</tbody></table>`;
}

// Column header -> [fighter 1 value, fighter 2 value], as the site prints them.
export type StatColumns = Record<string, [string, string]>;

export type FightPageOptions = {
    fighters?: { id: string; name: string; status: string }[];
    weightClass?: string;
    method?: string;
    round?: string;
    timeFormat?: string;
    details?: string;
    tables?: StatColumns[]; // the site prints two: totals, then significant strikes
};

export function fightPage(o: FightPageOptions = {}): string {
    const fighters = o.fighters ?? [
        { id: "aaa", name: "Alice Alpha", status: "W" },
        { id: "bbb", name: "Bea Bravo", status: "L" },
    ];
    const table = (cols: StatColumns) => `
        <table>
          <thead class="b-fight-details__table-head"><tr class="b-fight-details__table-row">
            ${Object.keys(cols).map((h) => `<th class="b-fight-details__table-col">${h}</th>`).join("")}
          </tr></thead>
          <tbody class="b-fight-details__table-body"><tr class="b-fight-details__table-row">
            ${Object.values(cols).map(([a, b]) => `
              <td class="b-fight-details__table-col">
                <p class="b-fight-details__table-text">${a}</p><p class="b-fight-details__table-text">${b}</p>
              </td>`).join("")}
          </tr></tbody>
        </table>`;
    return `
      <div class="b-fight-details__persons clearfix">
        ${fighters.map((f) => `
          <div class="b-fight-details__person">
            <i class="b-fight-details__person-status">${f.status}</i>
            <h3 class="b-fight-details__person-name">
              <a href="/fighter-details/${f.id}" class="b-link b-fight-details__person-link">${f.name}</a>
            </h3>
          </div>`).join("")}
      </div>
      <i class="b-fight-details__fight-title">
        ${o.weightClass ?? "Lightweight Bout"}
      </i>
      <p class="b-fight-details__text">
        <i class="b-fight-details__text-item_first"><i class="b-fight-details__label">Method:</i>
          <i style="font-style:normal">${o.method ?? "Decision - Unanimous"}</i></i>
        <i class="b-fight-details__text-item"><i class="b-fight-details__label">Round:</i> ${o.round ?? "3"}</i>
        <i class="b-fight-details__text-item"><i class="b-fight-details__label">Time:</i> 5:00</i>
        <i class="b-fight-details__text-item"><i class="b-fight-details__label">Time format:</i> ${o.timeFormat ?? "3 Rnd (5-5-5)"}</i>
        <i class="b-fight-details__text-item"><i class="b-fight-details__label">Referee:</i> Herb Dean</i>
      </p>
      <p class="b-fight-details__text">
        <i class="b-fight-details__text-item_first"><i class="b-fight-details__label">Details:</i></i>
        ${o.details ?? ""}
      </p>
      ${(o.tables ?? []).map(table).join("")}`;
}

export type FighterPageOptions = {
    name?: string;
    record?: string;
    height?: string;
    weight?: string;
    reach?: string;
    stance?: string;
    dob?: string;
};

export function fighterPage(o: FighterPageOptions = {}): string {
    const item = (label: string, value: string) => `
        <li class="b-list__box-list-item b-list__box-list-item_type_block">
          <i class="b-list__box-item-title b-list__box-item-title_type_width">${label}</i>
          ${value}
        </li>`;
    return `
      <h2 class="b-content__title">
        <span class="b-content__title-highlight">
          ${o.name ?? "Alice Alpha"}
        </span>
        <span class="b-content__title-record">
          Record: ${o.record ?? "10-2-1"}
        </span>
      </h2>
      <ul class="b-list__box-list">
        ${item("Height:", o.height ?? `5' 11"`)}
        ${item("Weight:", o.weight ?? "155 lbs.")}
        ${item("Reach:", o.reach ?? `72"`)}
        ${item("STANCE:", o.stance ?? "Orthodox")}
        ${item("DOB:", o.dob ?? "Apr 26, 1990")}
      </ul>
      <ul class="b-list__box-list">${item("SLpM:", "3.10")}</ul>`;
}
