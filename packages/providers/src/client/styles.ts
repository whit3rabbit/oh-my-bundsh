/** Scoped CSS for `@bundsh/providers` using DSH `--dsw-*` theme tokens. */

const STYLE_ID = 'bundsh-providers-style'

const CSS = `
.bpv-root{display:flex;flex-direction:column;gap:14px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.45;width:100%;max-width:960px}
.bpv-header{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.bpv-title-block{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1}
.bpv-title{margin:0;font-size:19px;font-weight:600;line-height:1.25;color:var(--dsw-alias-label-primary)}
.bpv-subtitle{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary)}
.bpv-header-actions{display:flex;align-items:center;gap:8px;flex-shrink:0;padding-top:1px}
.bpv-toolbar{position:sticky;top:0;z-index:2;display:flex;flex-direction:column;gap:8px;padding:6px 0 10px;background:var(--dsw-alias-bg-layer-2);border-bottom:0.5px solid var(--dsw-alias-border-l2)}
.bpv-search-wrap{position:relative;display:flex;align-items:center;width:100%}
.bpv-search-icon{position:absolute;left:10px;width:14px;height:14px;color:var(--dsw-alias-label-secondary);pointer-events:none}
.bpv-search{width:100%;box-sizing:border-box;height:34px;padding:0 36px 0 32px;border-radius:var(--dsw-radius-sm,6px);border:0.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;outline:none}
.bpv-search:focus{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-1px}
.bpv-search-clear{position:absolute;right:6px;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border:none;border-radius:4px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:14px;line-height:1;cursor:pointer}
.bpv-search-clear:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-3,rgba(128,128,128,0.16))}
.bpv-search-kbd{position:absolute;right:8px;padding:1px 6px;border-radius:4px;border:0.5px solid var(--dsw-alias-border-l3);color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;line-height:1.3;pointer-events:none}
.bpv-tabs{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.bpv-tab{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 9px;border-radius:999px;border:0.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;font-weight:500;cursor:pointer;transition:background 120ms ease,color 120ms ease,border-color 120ms ease}
.bpv-tab:not(.bpv-tab-active):hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-tertiary)}
.bpv-tab:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#3b82f6);outline-offset:1px}
.bpv-tab-active,.bpv-tab-active:hover,.bpv-tab-active:focus,.bpv-tab-active:focus-visible{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);border-color:var(--dsw-alias-label-primary)}
.bpv-tab-count{font-size:11px;font-variant-numeric:tabular-nums}
.bpv-toggle-pill{margin-left:auto;display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 9px;border-radius:999px;border:0.5px solid var(--dsw-alias-border-l3);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;font-weight:500;cursor:pointer}
.bpv-toggle-pill:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-tertiary)}
.bpv-toggle-pill-on{background:rgba(59,130,246,0.14);border-color:rgba(59,130,246,0.45);color:var(--dsw-alias-label-primary)}
.bpv-sections{display:flex;flex-direction:column;gap:20px;padding-bottom:16px}
.bpv-section{display:flex;flex-direction:column;gap:10px}
.bpv-section-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 8px;padding-bottom:4px;border-bottom:0.5px solid var(--dsw-alias-border-l2)}
.bpv-section-title-row{display:flex;align-items:baseline;gap:7px}
.bpv-section-title{margin:0;font-size:13.5px;font-weight:600;color:var(--dsw-alias-label-primary)}
.bpv-section-count{font-size:11.5px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.bpv-section-sub{margin:0;font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.bpv-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(235px,1fr));gap:8px;width:100%}
.bpv-card{display:flex;flex-direction:column;gap:7px;padding:10px 11px;min-width:0;width:100%;box-sizing:border-box;border-radius:var(--dsw-radius-md,8px);border:0.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);text-align:left;cursor:pointer;transition:border-color 120ms ease,background 120ms ease}
.bpv-card:hover{border-color:var(--dsw-alias-state-business-primary,#3b82f6);background:var(--dsw-alias-bg-layer-3,rgba(128,128,128,0.09))}
.bpv-card:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#3b82f6);outline-offset:1px}
.bpv-card-configured{border-color:rgba(34,197,94,0.45)}
.bpv-cell{display:flex;flex-direction:column;gap:4px;min-width:0}
.bpv-cell>.bpv-card{flex:1}
.bpv-cell-foot{display:flex;align-items:center;justify-content:flex-end;min-height:24px;padding:0 4px}
.bpv-refresh{padding-bottom:6px}
.bpv-card-top{display:flex;align-items:center;gap:9px;min-width:0}
.bpv-icon{width:28px;height:28px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;overflow:hidden;border:0.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3,rgba(128,128,128,0.12))}
body:not([data-ds-dark-theme]) .bpv-icon[data-tone=light]{background:#1f2937}
body[data-ds-dark-theme] .bpv-icon[data-tone=dark]{background:#f3f4f6}
.bpv-icon-img{width:19px;height:19px;object-fit:contain;display:block}
.bpv-icon-fallback{font-size:11px;font-weight:700;letter-spacing:0.02em;line-height:1}
.bpv-card-title-wrap{display:flex;flex-direction:column;min-width:0;flex:1}
.bpv-card-name{font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bpv-card-id{font-size:11px;color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bpv-card-badges{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
.bpv-badge{font-size:11px;font-weight:500;padding:1px 5.5px;border-radius:4px;border:0.5px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);background:rgba(128,128,128,0.08);white-space:nowrap}
.bpv-badge-local{border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary) 45%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 10%,transparent);color:color-mix(in srgb,var(--dsw-alias-state-business-primary) 60%,var(--dsw-alias-label-primary))}
.bpv-badge-free{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 45%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 10%,transparent);color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 60%,var(--dsw-alias-label-primary))}
.bpv-badge-ok{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 60%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 10%,transparent);color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 60%,var(--dsw-alias-label-primary))}
.bpv-badge-warn{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 45%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 10%,transparent);color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 50%,var(--dsw-alias-label-primary))}
.bpv-badge-china{border-color:color-mix(in srgb,var(--dsw-alias-chart-tools) 45%,transparent);background:color-mix(in srgb,var(--dsw-alias-chart-tools) 10%,transparent);color:color-mix(in srgb,var(--dsw-alias-chart-tools) 60%,var(--dsw-alias-label-primary))}
.bpv-card-note{margin:0;font-size:11px;color:var(--dsw-alias-label-secondary);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.bpv-card-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:auto;font-size:11px;color:var(--dsw-alias-label-secondary)}
.bpv-card-host{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.bpv-card-cta{font-weight:500;color:var(--dsw-alias-label-primary);flex-shrink:0}
.bpv-show-more{align-self:flex-start;padding:5px 11px;border-radius:var(--dsw-radius-sm,6px);border:0.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;font-weight:500;cursor:pointer}
.bpv-show-more:hover{border-color:var(--dsw-alias-state-business-primary,#3b82f6)}
.bpv-empty{padding:28px 16px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:13px;border:0.5px dashed var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md,8px)}
.bpv-banner{padding:9px 12px;border-radius:var(--dsw-radius-sm,6px);font-size:12px;border:0.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary)}
.bpv-banner-warn{border-color:rgba(245,158,11,0.45);color:var(--dsw-alias-label-primary)}
.bpv-banner-err{border-color:rgba(239,68,68,0.45);color:var(--dsw-alias-state-error-primary,#ef4444)}
.bpv-banner-ok{border-color:rgba(34,197,94,0.45);color:var(--dsw-alias-label-primary)}
.bpv-detail{display:flex;flex-direction:column;gap:14px;padding-bottom:20px;width:100%}
.bpv-back-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding-bottom:10px;border-bottom:0.5px solid var(--dsw-alias-border-l2)}
.bpv-back-btn{display:inline-flex;align-items:center;gap:6px;padding:4px 8px 4px 4px;border-radius:var(--dsw-radius-sm,6px);border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12.5px;font-weight:500;cursor:pointer}
.bpv-back-btn:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-3,rgba(128,128,128,0.12))}
.bpv-detail-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.bpv-detail-id-wrap{display:flex;align-items:center;gap:12px;min-width:0}
.bpv-detail-title{margin:0;font-size:18px;font-weight:600;color:var(--dsw-alias-label-primary);line-height:1.2}
.bpv-detail-sub{font-size:11.5px;color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.bpv-chip-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.bpv-form{display:flex;flex-direction:column;gap:14px}
.bpv-field{display:flex;flex-direction:column;gap:5px}
.bpv-field-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.bpv-label{font-size:12px;font-weight:500;color:var(--dsw-alias-label-primary)}
.bpv-hint{margin:0;font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.bpv-error{margin:0;font-size:11.5px;color:var(--dsw-alias-state-error-primary,#ef4444)}
.bpv-input,.bpv-select{box-sizing:border-box;width:100%;height:34px;padding:0 10px;border-radius:var(--dsw-radius-sm,6px);border:0.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;outline:none}
.bpv-input:focus,.bpv-select:focus{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-1px}
.bpv-input-sm{height:28px;font-size:12px;padding:0 8px}
.bpv-link{font-size:12px;color:var(--dsw-alias-state-business-primary,#60a5fa);text-decoration:none;flex-shrink:0}
.bpv-link:hover{text-decoration:underline}
.bpv-headers-box{border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm,6px);padding:10px;display:flex;flex-direction:column;gap:8px;background:var(--dsw-alias-bg-layer-1)}
.bpv-header-row{display:grid;grid-template-columns:1fr 1.4fr auto;gap:6px;align-items:center}
.bpv-toggle-btn{background:none;border:none;padding:2px 0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;font-weight:500;cursor:pointer;text-align:left;display:inline-flex;align-items:center;gap:6px}
.bpv-toggle-btn:hover{color:var(--dsw-alias-label-primary)}
.bpv-models-box{border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm,6px);padding:10px;display:flex;flex-direction:column;gap:8px;background:var(--dsw-alias-bg-layer-1)}
.bpv-model-add{display:flex;gap:6px}
.bpv-model-list{display:flex;flex-direction:column;gap:4px;max-height:240px;overflow-y:auto}
.bpv-model-item{display:flex;flex-direction:column;gap:4px;padding:6px 8px;border-radius:6px;border:0.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.bpv-model-row{display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px}
.bpv-model-id{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;min-width:0;overflow-wrap:anywhere;flex:1}
.bpv-model-price{flex:none;font-size:11px;color:var(--dsw-alias-label-secondary)}
.bpv-model-controls{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding-left:22px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.bpv-model-num{width:76px;height:24px;font-size:11px;padding:0 6px}
.bpv-action-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:12px;border-top:0.5px solid var(--dsw-alias-border-l2)}
.bpv-footer-right{display:flex;align-items:center;gap:8px}
.bpv-tos{display:flex;flex-direction:column;gap:8px}
.bpv-tos p{margin:0}
.bpv-tos-accept{display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;color:var(--dsw-alias-label-primary)}
.bpv-oauth{display:flex;flex-direction:column;gap:8px}
.bpv-oauth-run{display:flex;flex-direction:column;gap:8px;padding:8px 10px;border-radius:6px;border:0.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.bpv-oauth-code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;padding:1px 5px;border-radius:4px;border:0.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-1)}
.bpv-oauth-prompt{display:flex;flex-direction:column;gap:6px}
.bpv-oauth-import{display:flex;flex-direction:column;gap:6px}
`

export function ensureStyles(): void {
  if (typeof document === 'undefined') return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS
  ;(document.head ?? document.documentElement).appendChild(style)
}
