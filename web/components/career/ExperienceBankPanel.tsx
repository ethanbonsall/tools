import { ScreeningFields } from "./ScreeningFields";
import { TranscriptCard } from "./TranscriptCard";
import { isScreening, screening, invalidNumber } from "@/lib/screening";
import { useState } from "react";
import { FileUp, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import type { BoardSource, CareerProfile } from "@/lib/career";
import s from "@/styles/career.module.css";

function cleanList(items: string[]) {
  return items.map((item) => item.trim()).filter(Boolean);
}

function csvToList(text: string) {
  // Preserve the trailing comma and spaces while the user is typing.
  return text.split(",");
}

export type BankSectionId =
  | "profile"
  | "experience"
  | "projects"
  | "education"
  | "screening"
  | "targeting";

const BANK_TABS: { id: BankSectionId; label: string }[] = [
  { id: "profile", label: "Profile" },
  { id: "experience", label: "Experience" },
  { id: "projects", label: "Projects & Skills" },
  { id: "education", label: "Education" },
  { id: "screening", label: "Screening" },
  { id: "targeting", label: "Targeting & Boards" },
];

export function ExperienceBankPanel({
  initial,
  saving,
  onSave,
  onOpenImport,
  activeSection,
  onSectionChange,
  onSaveBoards,
  onFetchJobs,
}: {
  initial: CareerProfile;
  saving: boolean;
  onSave: (profile: CareerProfile) => void;
  onOpenImport: () => void;
  activeSection?: BankSectionId;
  onSectionChange?: (section: BankSectionId) => void;
  onSaveBoards?: (boards: BoardSource[]) => void;
  onFetchJobs?: () => void;
}) {
  const [draft, setDraft] = useState<CareerProfile>(initial);
  const [localSection, setLocalSection] = useState<BankSectionId>("profile");
  const currentSection = activeSection ?? localSection;
  const setSection = (id: BankSectionId) => {
    setLocalSection(id);
    onSectionChange?.(id);
  };
  const [boardKind, setBoardKind] = useState<BoardSource["kind"]>("greenhouse");
  const [boardSlug, setBoardSlug] = useState("");
  const [boardLabel, setBoardLabel] = useState("");

  const boards = draft.targeting.boards;
  function addBoard() {
    const cleanSlug = boardSlug.trim();
    if (!cleanSlug) return;
    if (boards.some((b) => b.kind === boardKind && b.slug === cleanSlug)) {
      setBoardSlug("");
      return;
    }
    const next: BoardSource[] = [
      ...boards,
      {
        kind: boardKind,
        slug: cleanSlug,
        ...(boardLabel.trim() ? { label: boardLabel.trim() } : {}),
      },
    ];
    updateTargeting({ boards: next });
    onSaveBoards?.(next);
    setBoardSlug("");
    setBoardLabel("");
  }

  function removeBoard(target: BoardSource) {
    const next = boards.filter(
      (x) => !(x.kind === target.kind && x.slug === target.slug),
    );
    updateTargeting({ boards: next });
    onSaveBoards?.(next);
  }

  const sectionCounts: Partial<Record<BankSectionId, number>> = {
    experience: draft.experiences.length,
    projects: draft.projects.length + draft.skills.length,
    education: draft.education.length,
    targeting: boards.length,
  };

  const t = draft.targeting;
  const invalid = screening.some(field =>
    invalidNumber(field, draft.qa_defaults.find(q => q.id === field.id)?.answer ?? ""));
  function save() {
    if (invalid) return;
    onSave({
      ...draft,
      targeting: {
        ...t,
        targetTitles: cleanList(t.targetTitles),
        locations: cleanList(t.locations),
        excludedCompanies: cleanList(t.excludedCompanies),
        excludedKeywords: cleanList(t.excludedKeywords),
      },
      experiences: draft.experiences.map((e) => ({
        ...e,
        tools: cleanList(e.tools),
        bullets: cleanList(e.bullets),
      })),
      projects: draft.projects.map((e) => ({
        ...e,
        tools: cleanList(e.tools),
        bullets: cleanList(e.bullets),
      })),
      skills: draft.skills.map((g) => ({ ...g, items: cleanList(g.items) })),
    });
  }

  const updateTargeting = (patch: Partial<CareerProfile["targeting"]>) =>
    setDraft((prev) => ({ ...prev, targeting: { ...prev.targeting, ...patch } }));

  return (
    <div className={s.bankGrid}>
      <div className="panel flex flex-wrap items-center justify-between gap-3 p-3 sm:p-3.5">
        <nav
          aria-label="Experience Bank sections"
          className="flex flex-wrap items-center gap-1.5"
        >
          {BANK_TABS.map(({ id, label }) => {
            const active = currentSection === id;
            const count = sectionCounts[id];
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => setSection(id)}
                className={`inline-flex items-center gap-1.5 rounded-[var(--radius-control)] px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-mint text-[var(--accent-fg)]"
                    : "border border-line bg-paper/50 text-muted hover:border-mint/40 hover:text-ink"
                }`}
              >
                <span>{label}</span>
                {typeof count === "number" && count > 0 && (
                  <span
                    className={`rounded-[var(--radius-xs)] px-1.5 py-0.5 text-[10px] tabular-nums leading-none ${
                      active
                        ? "bg-black/15 text-[var(--accent-fg)]"
                        : "bg-surface text-muted"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="hb-secondary"
            onClick={onOpenImport}
          >
            <FileUp size={15} />
            Import resume
          </button>
          <button
            type="button"
            className="hb-primary"
            disabled={saving || invalid}
            onClick={save}
          >
            <Save size={15} />
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>

      {currentSection === "profile" && (
      <>
      <section className={"panel " + s.bankSection}>
        <div className={s.sectionTitleRow}>
          <h3 style={{ margin: 0 }}>Master Profile &amp; Contact</h3>
        </div>
        <>
        <div className={s.formGrid}>
          <label className={s.field}>
            Full name
            <input
              value={draft.full_name}
              onChange={(e) =>
                setDraft({ ...draft, full_name: e.target.value })
              }
            />
          </label>
          <label className={s.field}>
            Headline
            <input
              placeholder="e.g. Senior Full-Stack Engineer"
              value={draft.headline}
              onChange={(e) => setDraft({ ...draft, headline: e.target.value })}
            />
          </label>
          <label className={s.field}>
            Email
            <input
              type="email"
              value={draft.email}
              onChange={(e) => setDraft({ ...draft, email: e.target.value })}
            />
          </label>
          <label className={s.field}>
            Phone
            <input
              value={draft.phone}
              onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
            />
          </label>
          <label className={s.field}>
            Location
            <input
              value={draft.location}
              onChange={(e) => setDraft({ ...draft, location: e.target.value })}
            />
          </label>
          <label className={`${s.field} ${s.fieldFull}`}>
            Master Summary
            <textarea
              rows={3}
              value={draft.summary}
              onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
            />
          </label>
        </div>
        <div className={s.sectionTitleRow}>
          <span className={s.note} style={{ margin: 0 }}>
            Links (GitHub, LinkedIn, Portfolio)
          </span>
          <button
            type="button"
            className="hb-secondary"
            onClick={() =>
              setDraft({
                ...draft,
                links: [
                  ...draft.links,
                  { id: crypto.randomUUID(), label: "", url: "" },
                ],
              })
            }
          >
            <Plus size={14} />
            Add link
          </button>
        </div>
        {draft.links.map((link, idx) => (
          <div key={link.id} className={s.formGrid}>
            <label className={s.field}>
              Label
              <input
                placeholder="GitHub"
                value={link.label}
                onChange={(e) => {
                  const links = draft.links.slice();
                  links[idx] = { ...link, label: e.target.value };
                  setDraft({ ...draft, links });
                }}
              />
            </label>
            <div className={s.field}>
              URL
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  placeholder="https://github.com/..."
                  value={link.url}
                  onChange={(e) => {
                    const links = draft.links.slice();
                    links[idx] = { ...link, url: e.target.value };
                    setDraft({ ...draft, links });
                  }}
                />
                <button
                  type="button"
                  aria-label="Remove link"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      links: draft.links.filter((l) => l.id !== link.id),
                    })
                  }
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          </div>
        ))}
        </>
      </section>

      <TranscriptCard owner={draft.user_id} />
      </>
      )}

      {currentSection === "screening" && (
      <section className={"panel " + s.bankSection}>
        <div className={s.sectionTitleRow}>
          <h3 style={{ margin: 0 }}>Screening questions</h3>
          <span className={s.note}>Review required</span>
        </div>
        <>
        <small className={s.note}>
          Discover copies these answers into your draft for review. Nothing is submitted automatically.
          Set your private salary minimum and exclusions under Search &amp; Targeting.
        </small>
        <ScreeningFields items={draft.qa_defaults} onChange={qa_defaults => setDraft({...draft, qa_defaults})} />
        {draft.qa_defaults.map((qa, idx) => !isScreening(qa) && (
          <div key={qa.id} className={s.subCard}>
            <div className={s.sectionTitleRow}>
              <strong>{qa.question || `Question ${idx + 1}`}</strong>
              <button
                type="button"
                aria-label="Delete Q&A"
                onClick={() =>
                  setDraft({
                    ...draft,
                    qa_defaults: draft.qa_defaults.filter(
                      (q) => q.id !== qa.id,
                    ),
                  })
                }
              >
                <Trash2 size={15} />
              </button>
            </div>
            <label className={s.field}>
              Question
              <input
                placeholder="Additional screening question"
                value={qa.question}
                onChange={(e) => {
                  const next = draft.qa_defaults.slice();
                  next[idx] = { ...qa, question: e.target.value };
                  setDraft({ ...draft, qa_defaults: next });
                }}
              />
            </label>
            <label className={s.field}>
              Default answer
              <textarea
                rows={2}
                value={qa.answer}
                onChange={(e) => {
                  const next = draft.qa_defaults.slice();
                  next[idx] = { ...qa, answer: e.target.value };
                  setDraft({ ...draft, qa_defaults: next });
                }}
              />
            </label>
          </div>
        ))}
        <div className={s.sectionTitleRow}>
            <button
              type="button"
              className="hb-secondary"
              onClick={() =>
                setDraft({
                  ...draft,
                  qa_defaults: [
                    ...draft.qa_defaults,
                    { id: crypto.randomUUID(), question: "", answer: "" },
                  ],
                })
              }
            >
              <Plus size={14} />
              Add custom question
            </button>
            <button type="button" className="hb-primary" disabled={saving || invalid} onClick={save}>
              {saving ? "Saving…" : "Save Experience Bank"}
            </button>
        </div>
        </>
      </section>
      )}

      {currentSection === "targeting" && (
      <>
      <section className={"panel " + s.bankSection}>
        <div className={s.sectionTitleRow}>
          <h3 style={{ margin: 0 }}>Search &amp; Targeting Criteria</h3>
        </div>
        <>
        <div className={s.formGrid}>
          <label className={s.field}>
            Target titles (comma-separated)
            <input
              placeholder="Software Engineer, Backend Engineer"
              value={t.targetTitles.join(",")}
              onChange={(e) =>
                updateTargeting({ targetTitles: csvToList(e.target.value) })
              }
            />
          </label>
          <label className={s.field}>
            Remote preference
            <select
              value={t.remotePref}
              onChange={(e) =>
                updateTargeting({
                  remotePref: e.target
                    .value as CareerProfile["targeting"]["remotePref"],
                })
              }
            >
              <option value="any">Any</option>
              <option value="remote">Remote only</option>
              <option value="hybrid">Hybrid</option>
              <option value="onsite">On-site</option>
            </select>
          </label>
          <label className={s.field}>
            Minimum salary ({t.currency})
            <input
              type="number"
              min={0}
              step={5000}
              placeholder="Optional, e.g. 75000"
              value={t.salaryMin ?? ""}
              onChange={(e) =>
                updateTargeting({
                  salaryMin: e.target.value ? Number(e.target.value) : null,
                })
              }
            />
            <small className={s.note}>
              Leave blank for no minimum filter. When set, higher-COL cities
              scale up automatically.
            </small>
          </label>
          <label className={s.field}>
            Maximum salary ({t.currency})
            <input
              type="number"
              min={0}
              step={5000}
              value={t.salaryMax ?? ""}
              onChange={(e) =>
                updateTargeting({
                  salaryMax: e.target.value ? Number(e.target.value) : null,
                })
              }
            />
          </label>
          <label className={s.field}>
            Preferred locations (comma-separated)
            <input
              placeholder="New York, San Francisco, Remote"
              value={t.locations.join(",")}
              onChange={(e) =>
                updateTargeting({ locations: csvToList(e.target.value) })
              }
            />
          </label>
          <label className={s.field}>
            Experience level
            <input
              placeholder="Mid, Senior, Staff"
              value={t.experienceLevel}
              onChange={(e) =>
                updateTargeting({ experienceLevel: e.target.value })
              }
            />
          </label>
          <label className={s.field}>
            Excluded companies (comma-separated)
            <input
              value={t.excludedCompanies.join(",")}
              onChange={(e) =>
                updateTargeting({
                  excludedCompanies: csvToList(e.target.value),
                })
              }
            />
          </label>
          <label className={s.field}>
            Excluded industries or keywords (comma-separated)
            <input
              placeholder="Matched against titles and descriptions"
              value={t.excludedKeywords.join(",")}
              onChange={(e) =>
                updateTargeting({ excludedKeywords: csvToList(e.target.value) })
              }
            />
          </label>
        </div>
        </>
      </section>

      <section className={"panel " + s.bankSection}>
        <div className={s.sectionTitleRow}>
          <h3 style={{ margin: 0 }}>Company Boards</h3>
          {onFetchJobs && (
            <button
              type="button"
              className="hb-primary"
              onClick={onFetchJobs}
            >
              <RefreshCw size={15} />
              Fetch &amp; Score Jobs
            </button>
          )}
        </div>
        <p className={s.note} style={{ margin: 0 }}>
          Add public Greenhouse, Lever or Ashby board slugs (e.g.{" "}
          <code>stripe</code>, <code>anthropic</code>, <code>figma</code>) to
          source and score roles against your Experience Bank.
        </p>
        <div className={s.formGrid}>
          <label className={s.field}>
            ATS Provider
            <select
              value={boardKind}
              onChange={(e) =>
                setBoardKind(e.target.value as BoardSource["kind"])
              }
            >
              <option value="greenhouse">Greenhouse</option>
              <option value="lever">Lever</option>
              <option value="ashby">Ashby</option>
            </select>
          </label>
          <label className={s.field}>
            Board slug
            <input
              placeholder="e.g. stripe"
              value={boardSlug}
              onChange={(e) => setBoardSlug(e.target.value)}
            />
          </label>
          <label className={s.field}>
            Display name (optional)
            <input
              placeholder="e.g. Stripe"
              value={boardLabel}
              onChange={(e) => setBoardLabel(e.target.value)}
            />
          </label>
        </div>
        <div>
          <button
            type="button"
            className="hb-secondary"
            disabled={!boardSlug.trim()}
            onClick={addBoard}
          >
            <Plus size={15} />
            Add board
          </button>
        </div>
        {boards.length > 0 && (
          <div className={s.boardList}>
            {boards.map((b) => (
              <div key={`${b.kind}:${b.slug}`} className={s.boardItem}>
                <span>
                  <small>{b.kind}</small>
                  {b.label || b.slug}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${b.slug}`}
                  onClick={() => removeBoard(b)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
      </>
      )}

      {currentSection === "experience" && (
      <section className={"panel " + s.bankSection}>
        <div className={s.sectionTitleRow}>
          <h3 style={{ margin: 0 }}>Work &amp; leadership</h3>
          <button
            type="button"
            className="hb-secondary"
            onClick={() =>
              setDraft({
                ...draft,
                experiences: [
                  ...draft.experiences,
                  {
                    id: crypto.randomUUID(),
                    company: "",
                    role: "",
                    location: "",
                    startDate: "",
                    endDate: "",
                    current: false,
                    bullets: [""],
                    tools: [],
                    metrics: "",
                  },
                ],
              })
            }
          >
            <Plus size={14} />
            Add role
          </button>
        </div>
        <>
        {draft.experiences.map((exp, idx) => (
          <div key={exp.id} className={s.subCard}>
            <div className={s.sectionTitleRow}>
              <strong>{exp.role || exp.company || `Role ${idx + 1}`}</strong>
              <button
                type="button"
                aria-label="Delete role"
                onClick={() =>
                  setDraft({
                    ...draft,
                    experiences: draft.experiences.filter(
                      (x) => x.id !== exp.id,
                    ),
                  })
                }
              >
                <Trash2 size={15} />
              </button>
            </div>
            <div className={s.formGrid}>
              <label className={s.field}>
                Experience type
                <select
                  value={exp.kind ?? "work"}
                  onChange={(e) => {
                    const next = draft.experiences.slice();
                    next[idx] = {
                      ...exp,
                      kind:
                        e.target.value === "leadership" ? "leadership" : "work",
                    };
                    setDraft({ ...draft, experiences: next });
                  }}
                >
                  <option value="work">Work</option>
                  <option value="leadership">Club or leadership</option>
                </select>
              </label>
              <label className={s.field}>
                Company or organization
                <input
                  value={exp.company}
                  onChange={(e) => {
                    const next = draft.experiences.slice();
                    next[idx] = { ...exp, company: e.target.value };
                    setDraft({ ...draft, experiences: next });
                  }}
                />
              </label>
              <label className={s.field}>
                Role / Title
                <input
                  value={exp.role}
                  onChange={(e) => {
                    const next = draft.experiences.slice();
                    next[idx] = { ...exp, role: e.target.value };
                    setDraft({ ...draft, experiences: next });
                  }}
                />
              </label>
              {/^software engineer(?:ing)? intern$/i.test(exp.role.trim()) && (
                <label>
                  <input type="checkbox" checked={exp.dataScienceTitle === "Data Science Intern"}
                    onChange={e => {
                      const next = draft.experiences.slice();
                      next[idx] = { ...exp, dataScienceTitle: e.target.checked ? "Data Science Intern" : undefined };
                      setDraft({ ...draft, experiences: next });
                    }} />
                  {" "}Use Data Science Intern on data, analytics, and ML résumés
                </label>
              )}
              <label className={s.field}>
                Location
                <input
                  value={exp.location}
                  onChange={(e) => {
                    const next = draft.experiences.slice();
                    next[idx] = { ...exp, location: e.target.value };
                    setDraft({ ...draft, experiences: next });
                  }}
                />
              </label>
              {exp.kind !== "leadership" && (
                <details>
                  <summary>Employment details for applications</summary>
                  {([
                    ["employerPhone", "Company phone"],
                    ["streetAddress", "Employer street address"],
                    ["supervisor", "Supervisor’s name"],
                    ["leavingReason", "Reason for leaving"],
                  ] as const).map(([key, label]) => (
                    <label key={key} className={s.field}>
                      {label}
                      <input
                        value={exp[key] ?? ""}
                        onChange={(e) => {
                          const next = draft.experiences.slice();
                          next[idx] = { ...exp, [key]: e.target.value };
                          setDraft({ ...draft, experiences: next });
                        }}
                      />
                    </label>
                  ))}
                </details>
              )}
              <label className={s.field}>
                Tools / Stack (comma-separated)
                <input
                  value={exp.tools.join(",")}
                  onChange={(e) => {
                    const next = draft.experiences.slice();
                    next[idx] = { ...exp, tools: csvToList(e.target.value) };
                    setDraft({ ...draft, experiences: next });
                  }}
                />
              </label>
              <label className={s.field}>
                Start date
                <input
                  placeholder="2023-01"
                  value={exp.startDate}
                  onChange={(e) => {
                    const next = draft.experiences.slice();
                    next[idx] = { ...exp, startDate: e.target.value };
                    setDraft({ ...draft, experiences: next });
                  }}
                />
              </label>
              <label className={s.field}>
                End date (or check Current)
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input
                    placeholder="2025-06"
                    disabled={exp.current}
                    value={exp.current ? "Present" : exp.endDate}
                    onChange={(e) => {
                      const next = draft.experiences.slice();
                      next[idx] = { ...exp, endDate: e.target.value };
                      setDraft({ ...draft, experiences: next });
                    }}
                  />
                  <label
                    style={{ display: "flex", gap: 4, whiteSpace: "nowrap" }}
                  >
                    <input
                      type="checkbox"
                      checked={exp.current}
                      onChange={(e) => {
                        const next = draft.experiences.slice();
                        next[idx] = { ...exp, current: e.target.checked };
                        setDraft({ ...draft, experiences: next });
                      }}
                    />
                    Current
                  </label>
                </div>
              </label>
              <label className={`${s.field} ${s.fieldFull}`}>
                What you did and the result (one per line)
                <textarea
                  rows={4}
                  value={exp.bullets.join("\n")}
                  onChange={(e) => {
                    const next = draft.experiences.slice();
                    next[idx] = {
                      ...exp,
                      bullets: e.target.value.split("\n"),
                    };
                    setDraft({ ...draft, experiences: next });
                  }}
                />
              </label>
            </div>
          </div>
        ))}
        </>
      </section>
      )}

      {currentSection === "projects" && (
      <section className={"panel " + s.bankSection}>
        <div className={s.sectionTitleRow}>
          <h3 style={{ margin: 0 }}>Projects &amp; Skills</h3>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="hb-secondary"
              onClick={() =>
                setDraft({
                  ...draft,
                  projects: [
                    ...draft.projects,
                    {
                      id: crypto.randomUUID(),
                      name: "",
                      role: "",
                      url: "",
                      dates: "",
                      bullets: [""],
                      tools: [],
                    },
                  ],
                })
              }
            >
              <Plus size={14} />
              Add project
            </button>
            <button
              type="button"
              className="hb-secondary"
              onClick={() =>
                setDraft({
                  ...draft,
                  skills: [
                    ...draft.skills,
                    { id: crypto.randomUUID(), category: "", items: [] },
                  ],
                })
              }
            >
              <Plus size={14} />
              Add skill group
            </button>
          </div>
        </div>
        <>
        {draft.projects.map((proj, idx) => (
          <div key={proj.id} className={s.subCard}>
            <div className={s.sectionTitleRow}>
              <strong>{proj.name || `Project ${idx + 1}`}</strong>
              <button
                type="button"
                aria-label="Delete project"
                onClick={() =>
                  setDraft({
                    ...draft,
                    projects: draft.projects.filter((p) => p.id !== proj.id),
                  })
                }
              >
                <Trash2 size={15} />
              </button>
            </div>
            <div className={s.formGrid}>
              <label className={s.field}>
                Project name
                <input
                  value={proj.name}
                  onChange={(e) => {
                    const next = draft.projects.slice();
                    next[idx] = { ...proj, name: e.target.value };
                    setDraft({ ...draft, projects: next });
                  }}
                />
              </label>
              <label className={s.field}>
                Tools (comma-separated)
                <input
                  value={proj.tools.join(",")}
                  onChange={(e) => {
                    const next = draft.projects.slice();
                    next[idx] = { ...proj, tools: csvToList(e.target.value) };
                    setDraft({ ...draft, projects: next });
                  }}
                />
              </label>
              <label className={`${s.field} ${s.fieldFull}`}>
                Problem, action and result (one per line)
                <textarea
                  rows={3}
                  value={proj.bullets.join("\n")}
                  onChange={(e) => {
                    const next = draft.projects.slice();
                    next[idx] = {
                      ...proj,
                      bullets: e.target.value.split("\n"),
                    };
                    setDraft({ ...draft, projects: next });
                  }}
                />
              </label>
            </div>
          </div>
        ))}
        {draft.skills.map((grp, idx) => (
          <div key={grp.id} className={s.formGrid}>
            <label className={s.field}>
              Skill category
              <input
                placeholder="Languages"
                value={grp.category}
                onChange={(e) => {
                  const next = draft.skills.slice();
                  next[idx] = { ...grp, category: e.target.value };
                  setDraft({ ...draft, skills: next });
                }}
              />
            </label>
            <div className={s.field}>
              Skills (comma-separated)
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  placeholder="TypeScript, Python, PostgreSQL"
                  value={grp.items.join(",")}
                  onChange={(e) => {
                    const next = draft.skills.slice();
                    next[idx] = { ...grp, items: csvToList(e.target.value) };
                    setDraft({ ...draft, skills: next });
                  }}
                />
                <button
                  type="button"
                  aria-label="Remove skill group"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      skills: draft.skills.filter((g) => g.id !== grp.id),
                    })
                  }
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          </div>
        ))}
        </>
      </section>
      )}

      {currentSection === "education" && (
      <section className={"panel " + s.bankSection}>
        <div className={s.sectionTitleRow}>
          <h3 style={{ margin: 0 }}>Education</h3>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="hb-secondary"
              onClick={() =>
                setDraft({
                  ...draft,
                  education: [
                    ...draft.education,
                    {
                      id: crypto.randomUUID(),
                      school: "",
                      degree: "",
                      field: "",
                      gradDate: "",
                      gpa: "",
                      highlights: [],
                    },
                  ],
                })
              }
            >
              <Plus size={14} />
              Add education
            </button>
          </div>
        </div>
        <>
        {draft.education.map((edu, idx) => (
          <div key={edu.id} className={s.subCard}>
            <div className={s.sectionTitleRow}>
              <strong>{edu.school || `Education ${idx + 1}`}</strong>
              <button
                type="button"
                aria-label="Delete education"
                onClick={() =>
                  setDraft({
                    ...draft,
                    education: draft.education.filter((e) => e.id !== edu.id),
                  })
                }
              >
                <Trash2 size={15} />
              </button>
            </div>
            <div className={s.formGrid}>
              <label className={s.field}>
                School
                <input
                  value={edu.school}
                  onChange={(e) => {
                    const next = draft.education.slice();
                    next[idx] = { ...edu, school: e.target.value };
                    setDraft({ ...draft, education: next });
                  }}
                />
              </label>
              <label className={s.field}>
                Degree
                <input
                  placeholder="B.S."
                  value={edu.degree}
                  onChange={(e) => {
                    const next = draft.education.slice();
                    next[idx] = { ...edu, degree: e.target.value };
                    setDraft({ ...draft, education: next });
                  }}
                />
              </label>
              <label className={s.field}>
                Field of study
                <input
                  placeholder="Computer Science"
                  value={edu.field}
                  onChange={(e) => {
                    const next = draft.education.slice();
                    next[idx] = { ...edu, field: e.target.value };
                    setDraft({ ...draft, education: next });
                  }}
                />
              </label>
              <label className={s.field}>
                Graduation date
                <input
                  placeholder="May 2024"
                  value={edu.gradDate}
                  onChange={(e) => {
                    const next = draft.education.slice();
                    next[idx] = { ...edu, gradDate: e.target.value };
                    setDraft({ ...draft, education: next });
                  }}
                />
              </label>
            </div>
          </div>
        ))}
        </>
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button
            type="button"
            className="hb-primary"
            disabled={saving || invalid}
            onClick={save}
          >
            <Save size={15} />
            {saving ? "Saving…" : "Save Experience Bank"}
          </button>
        </div>
      </section>
      )}
    </div>
  );
}
