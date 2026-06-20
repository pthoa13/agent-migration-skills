#!/usr/bin/env python3
"""Validate a migration/<workflow>/ workspace against the SDLC gates.

Checks artifact presence, rule->testcase->target coverage, mode honesty
(live vs simulated/spec-only), and orphan behaviors. Prints a gate report
and exits non-zero if any gate is RED.

Usage:
    python validate_workspace.py migration/service-synchronization
    python validate_workspace.py migration/service-synchronization --json
"""
from __future__ import annotations
import json
import sys
from pathlib import Path


def load_json(path: Path):
    """Return parsed JSON or None if missing/invalid (defensive: partial workspaces are normal)."""
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError, OSError):
        return None


def ids(items, *keys):
    """Collect the first present key from each dict item; ignore non-dict entries (tolerates legacy formats)."""
    out = set()
    for it in items or []:
        if not isinstance(it, dict):
            continue
        for k in keys:
            if it.get(k):
                out.add(it[k])
                break
    return out


class Report:
    def __init__(self):
        self.gates: dict[str, tuple[str, str]] = {}  # name -> (status, evidence/note)

    def set(self, name: str, status: str, note: str = ""):
        self.gates[name] = (status, note)

    def worst(self) -> str:
        order = {"green": 0, "amber": 1, "red": 2}
        return max((s for s, _ in self.gates.values()), key=lambda s: order.get(s, 2), default="green")


def validate(ws: Path) -> Report:
    r = Report()

    def g(name, ok, evidence, *, amber_if=False):
        if ok:
            r.set(name, "green", evidence)
        elif amber_if:
            r.set(name, "amber", evidence)
        else:
            r.set(name, "red", evidence)

    # --- Step 0: intake ---
    profile = load_json(ws / "00-intake/project-profile.json")
    health = load_json(ws / "00-intake/mcp-health.json")
    g("Intake Complete", profile is not None, "00-intake/project-profile.json")
    g("MCP Audited", health is not None and "mode" in (health or {}),
      f"mode={ (health or {}).get('mode') }")

    # --- Step 1: impact ---
    impact = load_json(next(iter(ws.glob("03-impact/*.impact.json")), ws / "03-impact/none"))
    order = load_json(ws / "03-impact/migration-order.json")
    g("Impact Known", impact is not None and order is not None,
      "03-impact/*.impact.json + migration-order.json")

    # --- Step 2: knowledge + business rules ---
    rules = load_json(ws / "01-knowledge/business-rules.json") or {}
    rule_ids = ids(rules.get("rules"), "id", "anchorId")
    g("Knowledge Recovered", bool(rule_ids), f"{len(rule_ids)} business rules")

    # --- Step 3: spec (anchors + every business rule represented) ---
    spec = load_json(next(iter(ws.glob("02-spec/*.workflow.json")), ws / "02-spec/none")) or {}
    spec_anchors = ids(spec.get("rules"), "anchorId", "id")
    handoff = (ws / "02-spec/living-docs-handoff.md").exists()
    g("Spec Recoverable", bool(spec_anchors), f"{len(spec_anchors)} spec rule anchors")
    g("Specs Living-Docs-Ready", bool(spec_anchors) and handoff,
      "anchors + living-docs-handoff.md", amber_if=bool(spec_anchors) and not handoff)

    # --- Step 5: testcases + coverage + validation mode ---
    index = load_json(ws / "05-tests/golden-cases/index.json") or {}
    coverage = index.get("coverage", {})
    case_ids = {c.get("id") for c in index.get("cases", [])}
    src = load_json(ws / "05-tests/source-results.json") or {}
    src_mode = src.get("mode")
    uncovered_rules = sorted(spec_anchors - set(coverage.keys())) if spec_anchors else []
    behavior_pinned_ok = bool(case_ids) and not uncovered_rules
    g("Behavior Pinned",
      behavior_pinned_ok and src_mode == "live",
      f"{len(case_ids)} cases, uncovered_rules={uncovered_rules}, source mode={src_mode}",
      amber_if=behavior_pinned_ok and src_mode != "live")

    # --- Step 6: plan coverage + codegen ---
    cov = load_json(ws / "06-migration/coverage-map.json") or {}
    plan_uncovered = cov.get("uncoveredRules", ["<missing coverage-map>"] if not cov else [])
    plan_unmapped = cov.get("unmappedRules", ["<missing coverage-map>"] if not cov else [])
    g("Plan Approved", bool(cov) and not plan_uncovered and not plan_unmapped,
      f"uncovered={plan_uncovered}, unmapped={plan_unmapped}")
    modstat = load_json(ws / "06-migration/module-status.json") or {}
    files = [f for f in modstat.get("files", []) if isinstance(f, dict)]
    stubs = [f.get("target") for f in files if f.get("status") in ("partial", "stub")]
    g("Target Implemented", bool(files), f"{len(files)} files, stubs/partial={stubs}",
      amber_if=bool(files) and bool(stubs))

    # --- Step 7: verify + reconcile + traceability ---
    tgt = load_json(ws / "05-tests/target-results.json") or {}
    tgt_mode = tgt.get("mode")
    parity = load_json(ws / "05-tests/parity-results.json") or {}
    pcases = [c for c in parity.get("cases", []) if isinstance(c, dict)]
    gaps = [c for c in pcases if c.get("result") == "gap"]
    open_gaps = load_json(ws / "07-gap/open-gaps.json") or {}
    matrix = (ws / "08-living-docs/traceability-matrix.md").exists()

    g("Verified", bool(pcases) and tgt_mode == "live",
      f"target mode={tgt_mode}, parity cases={len(pcases)}",
      amber_if=bool(pcases) and tgt_mode != "live")

    undecided = [g_["id"] for g_ in gaps if not g_.get("decision")] if isinstance(open_gaps, dict) else []
    g("Reconciled", bool(pcases) and not undecided,
      f"{len(gaps)} gaps, undecided={undecided}")

    # Orphan check: every spec anchor must reach a traceable testcase + a coverage row.
    cov_rule_ids = ids(cov.get("rows"), "ruleAnchorId")
    orphans = sorted(spec_anchors - cov_rule_ids) if spec_anchors else []
    g("Traceable", matrix and not orphans, f"matrix={matrix}, orphan_rules={orphans}")

    return r


def main(argv: list[str]) -> int:
    args = [a for a in argv[1:] if not a.startswith("--")]
    as_json = "--json" in argv
    if not args:
        print(__doc__)
        return 2
    ws = Path(args[0])
    if not ws.is_dir():
        print(f"workspace not found: {ws}", file=sys.stderr)
        return 2

    rep = validate(ws)
    if as_json:
        print(json.dumps({k: {"status": s, "note": n} for k, (s, n) in rep.gates.items()}, indent=2))
    else:
        icon = {"green": "✅", "amber": "🟡", "red": "❌"}
        print(f"\nMigration gate report — {ws}\n" + "=" * 60)
        for name, (status, note) in rep.gates.items():
            print(f"  {icon.get(status, '?')} {status.upper():5}  {name:26} {note}")
        print("=" * 60)
        worst = rep.worst()
        print(f"  overall: {icon.get(worst)} {worst.upper()}\n")

    return 0 if rep.worst() != "red" else 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
