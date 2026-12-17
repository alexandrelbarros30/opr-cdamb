<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Load SEI content scripts on demand, only into same-origin frames missing a live relay; keep idle browsing free of extension DOM scans and never reload SEI tabs merely to restore messaging.
- Cache annotation-column discovery only within one process-list read so large lists avoid repeated table scans without retaining stale DOM state.
- Internal-block inclusion must wait on visible dialog closure, not retained hidden rows or fixed sleeps; a missing response or timeout must never count as success.
- Internal-block quick search and closure checks execute only in frame 0, inspecting visible same-origin dialog frames synchronously and returning captured alerts together; unrelated navigating frames must not hold the queue.
- Confirm internal-block process opening concurrently across all SEI tabs, including reused tabs, after one search submission; this avoids serial tab waits and duplicate searches.
- After internal-block inclusion is confirmed, the next quick search runs from the same SEI tab's own Pesquisar field; no row-link reopening or extra tab waits, because those waits left the UI stuck on "Incluindo...".
- Internal-block row selection and OK run inside the dialog's own frame (all frames probed); before clicking, that frame writes a per-attempt receipt to the top frame, which is read first on each probe, because frame-0-only selection failed in real SEI and lost iframe replies must not repeat OK.
- Resolve reusable SEI annotation data by exact normalized process in src/lib/sei-annotation.ts; never borrow the authorization/RG of another selected process.
- Use the same document-title RG extraction across accessible frames in both SEI readers, including the generation path, so annotation sources stay consistent.
- Annotation writing and clearing share one dialog submission path; clearing succeeds only after the exact process row has a discovered annotation column read back empty, never on missing replies.
- Military history uses structured per-material results and original spreadsheet order, with incremental owner-scoped upserts and user-scoped local retry copies; this preserves partial deliveries and prevents duplicate logs after connection loss.
- Live monitoring snapshots retain the current run's targets and per-attempt states independently of recovery success receipts; counters derive from the same rows and the final snapshot survives recovery-session closure.
- Gate optional colete printing in the web orchestration after confirmed registration, using a run-scoped toggle snapshot; this avoids opening print tabs when disabled and keeps history accurate.
- Send selected certificate PDFs one RG at a time from the web page to `certificado-sei.js` as transient base64; never persist PDF contents, and confirm the SEI attachment list and saved tree entry before reporting success.
- Mirror SisMatBel saves through the open SCautela individual-guide tab in MAIN world, preserving its CSRF tokens and session; never POST from the extension worker, because cross-origin requests may be rejected.
- Read all mirror materials via same-session SisMatBel controller.php, then fill the SCautela native form and await its material lookups before serializing; this prevents hidden tabs from dropping materials and preserves native guide numbering.
- SCautela mirror: scautela.js runs in all SisMatBel frames, snapshots the open material modal on Salvar/Sim and mirrors after "<material> ... com sucesso" (success-banner fallback deduped in sessionStorage); Controle fields resolve by name, then label; worker keeps per-RG step data in session storage, because operators work from home.php modals.
- Munition delivery term (.docx) is generated client-side from public/modelos/termo-municao.docx ({{FIELD}} placeholders, filled via src/lib/termo-municao.ts with JSZip) so the original crest, fonts and paragraphs stay intact.
- Automatic and manual munition-term downloads share a per-screen generation lock and successful-data key; this prevents duplicate unchanged terms while allowing corrections and failed-download retries.
- The munition term .docx is triggered by clicks on "Imprimir Carteirinha" in SisMatBel: scautela.js reads header data and ammo rows (returned lot = lot seen when the ficha opened, else the latest different lot) and opens /termo-municao with query params that auto-generate; reuses the single web generator.
- SCautela mirror is per material: RG lookup sends only the RG; each SisMatBel save (arma/munição/colete) sends only that material's fields (authorization/cautela still reused from the arma), and success banners without a recognizable material type mirror nothing, because operators launch each material individually.
 - Munition mirroring requires an input-edited lot snapshot and confirmed save; strip ammunition from non-munition payloads, including session recovery and manual ficha resend, so preloaded or cached lots cannot reach Controle.
- Operators are Supabase users created only by an admin server function with synthetic email `<rg>@operador.sismatbel.local` (login = RG); the munition term's "Homologado por" block comes from the signed-in user's profile ({{OP_*}} placeholders), never hardcoded.
- Admin-only screens (Operadores, Histórico, Automação oficial, Monitoramento, Cadastro em massa) are enforced by RLS + server-fn has_role checks + `exigirAdmin` beforeLoad; menu hiding is cosmetic since DevTools bypass client checks.
- SEI process regexes accept SEI-35/063/001223/2019 and SEI-350034/003342/2022; old-only matching stalled attachments.
- The SiGA logo is the CDN pointer src/assets/siga-logo.png.asset.json and the tab icon is public/favicon.png cropped from the same artwork; replace both together so the brand never diverges.
- Munition: aggregate in SQL, export bounded batches, register owner/day/data-unique terms before download; legacy evidence never counts as exchanges.
- Certificate SEI: post-search; Externo; auto-OK 'já está aberto'; confirmed RG > Somente concluir/Salvar > close on completion. Retry Concluir click; Salvar once. Form fill: only wrong fields, 2 stable reads, one attach.
- Despacho com anexo: after confirmed Anexo, exact "Despacho" from model doc, Salvar once; never conclude/close tab; skip if a Despacho follows the Anexo.
