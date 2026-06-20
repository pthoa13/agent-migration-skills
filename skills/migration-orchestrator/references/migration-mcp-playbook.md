# Migration MCP Playbook

Concrete recipes for using the Hyper Dev MCP servers during a **doc-less migration** — porting a system whose only reliable artifact is its source code. Shared by all `migration-*` skills.

The premise of this kit: most legacy systems have **no spec and no knowledge base**. So the **code graph (graph_mcp) is the primary source of truth**, and the document store (mind_mcp) is *opportunistic enrichment* that is often empty. Recovering a correct, complete migration from code alone is the whole point.

> Tool names below were validated against Hyper Dev MCP servers in June 2026. Call `list_mcp_functions` at session start to confirm the current set, since MCP servers evolve.

## Server ↔ logical name mapping

| Logical name in skills | MCP server (`.mcp.json`) | Tool prefix in Claude Code |
| --- | --- | --- |
| `graph_mcp` | `hyper-graph` | `mcp__hyper-graph__<tool>` |
| `mind_mcp` | `hyper-mind` | `mcp__hyper-mind__<tool>` |

### Project activation facts

- graph_mcp: choose the parser/database that matches the current repository. Example: TypeScript projects may use `parser_type="ts"` and `database_name="neo4j"` when that graph backend is configured. Call `activate_project(...)` once to set defaults.
- mind_mcp: document collections are often empty in doc-less migrations. Empty `hybrid_search` / `list_source_ids` results are normal and should not block correctness.
- Empty-string parameters are treated as "not provided".

## Operating modes (reframed for doc-less migration)

- **`code-graph mode` (default & expected here)**: graph_mcp populated, mind_mcp empty. Fully sufficient for a correct migration — correctness is proven by structure (graph) + parity of real source/target runs, neither of which needs docs. Do **not** mark gates amber just because mind is empty.
- **`enriched mode`**: both populated. Use mind_mcp to recover *intent / business rationale / naming* on top of the graph. A bonus, never a prerequisite.
- **`code-first-degraded`**: graph_mcp also unavailable → fall back to local `rg`/file reads, downgrade confidence one tier, record the limitation. This is the only true degraded mode.

**mind_mcp is never on the correctness path.** It only enriches the *why*. Missing docs ⇒ rely on graph + inferred behavior, push intent uncertainty to `openQuestions`, and let real-run parity be the proof.

## graph_mcp tool map (verified)

| Need | Tool |
| --- | --- |
| Discover the live tool set + params | `list_mcp_functions` |
| List parsers / DBs / vector collections (audit) | `list_parsers`, `list_databases`, `list_qdrant_collections` |
| Set default parser + database | `activate_project` |
| Resolve a file to its symbols | `listup_symbols_matching_file_path` |
| Inspect classes & methods in a path | `listup_class_matching_path` |
| Find a function/class/method by name | `search_functions` |
| Find logic by snippet/constant/label/error text | `search_by_code` |
| Semantic / vector search over the graph | `semantic_search`, `explore_graph` |
| List application entry points | `list_up_entrypoint` |
| Inspect one / several symbols | `get_symbol`, `get_node_details` |
| Trace callers/callees/local neighborhood | `query_subgraph` |
| Find a path between entry point and symbol/output | `find_paths` |
| Find a module-to-module integration path | `find_path_between_module` |
| Inspect callbacks/virtual/indirect calls | `list_possible_calls` |
| Trace runtime/data flow | `trace_flow`, `trace_flow_between_module`, `reconstruct_flow` |
| Find who calls an API endpoint / full API call chain | `find_callers_of_endpoint`, `get_api_call_chain` |
| Workflow grouping & impact | `analyze_workflow_impact`, `find_workflows_containing`, `find_screen_workflows` |
| **Migration order** (dependency planning) | `plan_dependency_order`, `plan_file_dependency_order`, `plan_function_dependency_order`, `topological_sort`, `compute_scc` |
| Living Docs v2 (code↔doc tracing) | `livingdoc_list_documents`, `livingdoc_get_links_for_symbol`, `livingdoc_get_links_for_document`, `livingdoc_get_links_by_anchor`, `livingdoc_get_link_stats`, `livingdoc_trace_path`, `livingdoc_validate_links`, `livingdoc_derive_anchors_for_file` |

> `compute_scc` + `topological_sort` + `plan_*_dependency_order` are the engine for a safe **migration order** (leaves → services → controllers, cycles flagged). Prefer these over hand-derived ordering.

## mind_mcp tool map (verified)

| Need | Tool |
| --- | --- |
| Requirement/spec/business-rule/feature search | `hybrid_search` |
| Ordered procedure / numbered workflow | `sequential_search` |
| Related domain/entity relationships | `query_graph_rag_relation` |
| Worksheet-style specs / testcase tables | `query_worksheet`, `list_worksheet_documents`, `ingest_worksheet` |
| Search across other projects' docs | `cross_project_search` |
| Exact paragraph text (after source IDs known) | `get_paragraph_text` |
| Audit / discovery | `list_qdrant_collections`, `list_source_ids` |
| Living Docs v2 (doc-side) | `livingdoc_search_with_links`, `livingdoc_list_linked_documents`, `livingdoc_get_doc_links_with_text`, `livingdoc_get_anchor_text`, `livingdoc_get_code_for_paragraph`, `livingdoc_trace_from_paragraph` |
| Reconstruct flow from docs | `reconstruct_flow` |

> Treat any mind result as a bonus; never block on it. `cross_project_search` may surface reusable patterns from sibling projects when your MCP server supports it.

## Recovery query sequence (graph-first, per workflow)

1. **Audit**: `list_parsers` → choose parser; `list_databases` → choose database; `activate_project(parser_type="<parser>", database_name="<database>")`. Note mind collections via `list_qdrant_collections` (record empty = code-graph mode).
2. **Entry points**: `list_up_entrypoint` and/or `search_by_code` on route prefixes; `find_callers_of_endpoint` / `get_api_call_chain` to bridge controller→service→client.
3. **Structure**: `get_node_details` on candidates → `query_subgraph` for the real call chain → `find_paths` controller→service→repository/adapter sinks.
4. **Behavior/flow**: `trace_flow` / `reconstruct_flow` to recover control/data flow and branch/error paths (the basis for behavior cards).
5. **Migration order**: `compute_scc` (find cycles) → `topological_sort` / `plan_function_dependency_order` for the safe porting sequence.
6. **Intent (only if docs exist)**: `mind_mcp.hybrid_search` / `sequential_search` / `query_graph_rag_relation`. If empty, infer intent from code + tests and record `openQuestions`.
7. **Fill gaps locally**: `rg` over tests/DTOs/entities for branches, error strings, validation; mark `medium`/`low`.

## Evidence labels (cite these in every artifact)

- `graph_mcp:search_functions:<symbol>`
- `graph_mcp:search_by_code:<keyword>`
- `graph_mcp:semantic_search:<query>`
- `graph_mcp:list_up_entrypoint:<area>`
- `graph_mcp:get_symbol:<symbol>` / `graph_mcp:get_node_details:<symbol>`
- `graph_mcp:query_subgraph:<symbol>`
- `graph_mcp:find_paths:<from>-><to>`
- `graph_mcp:find_path_between_module:<a>-><b>`
- `graph_mcp:get_api_call_chain:<endpoint>` / `graph_mcp:find_callers_of_endpoint:<endpoint>`
- `graph_mcp:trace_flow:<symbol>` / `graph_mcp:reconstruct_flow:<workflow>`
- `graph_mcp:list_possible_calls:<symbol>`
- `graph_mcp:analyze_workflow_impact:<workflow>` / `graph_mcp:find_workflows_containing:<symbol_or_module>`
- `graph_mcp:topological_sort:<scope>` / `graph_mcp:plan_function_dependency_order:<scope>` / `graph_mcp:compute_scc:<scope>`
- `graph_mcp:livingdoc_get_links_for_symbol:<symbol>`
- `mind_mcp:hybrid_search:<query>` / `mind_mcp:sequential_search:<query>` / `mind_mcp:query_graph_rag_relation:<entity>`
- `mind_mcp:get_paragraph_text:<source_id>`
- `local_rg:<path_or_query>`
- `source_file:<path>`

## Confidence rules

- `high`: exact graph result, or confirmed by reading the cited source file, or proven by a real run.
- `medium`: partial graph evidence or strong local match.
- `low`: inferred from naming/structure only, or intent guessed because no docs exist.
- `unavailable`: no evidence source.

Never promote a `low` assumption to a confirmed rule. Park it in `openQuestions` / `Potential / Unconfirmed`. For doc-less projects, intent claims are commonly `low/medium` — that is acceptable as long as behavior is later pinned by real-run parity.

## Conflict resolution (when docs do exist)

- Code **structure** → trust `graph_mcp` (current code wins over stale docs).
- Domain **intent / business rule** → trust `mind_mcp`.
- Equal-confidence disagreement → report both, flag `MANUAL_VERIFICATION_NEEDED`.
