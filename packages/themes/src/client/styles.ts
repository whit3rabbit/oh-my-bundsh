/** Styles of the settings page, in the engine's own tokens. */
const STYLE_ID = 'bundsh-themes-style'

const CSS = `
.bth-root{display:flex;flex-direction:column;gap:16px;width:100%;max-width:960px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.45}
.bth-header{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:12px}
.bth-title{margin:0;font-size:19px;font-weight:600;line-height:1.25}
.bth-subtitle{margin:3px 0 0;font-size:12px;color:var(--dsw-alias-label-secondary)}
.bth-actions{display:flex;flex-wrap:wrap;gap:8px}
.bth-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px;margin:0;padding:0;list-style:none}
.bth-card{display:flex;flex-direction:column;min-width:0;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-layer-1);overflow:hidden}
.bth-card-on{border-color:var(--dsw-alias-state-business-primary);box-shadow:0 0 0 1px var(--dsw-alias-state-business-primary)}
.bth-pick{display:flex;flex-direction:column;gap:8px;width:100%;padding:10px;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
.bth-pick:hover{background:var(--dsw-alias-interactive-bg-hover)}
.bth-pick:disabled{cursor:progress}
.bth-pick:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:-2px;border-radius:var(--dsw-radius-md,12px)}
.bth-picture{display:flex;height:68px;border-radius:7px;overflow:hidden;border:1px solid var(--dsw-alias-border-l2)}
.bth-half{flex:1;display:flex;flex-direction:column;justify-content:space-between;padding:8px;min-width:0}
.bth-line{height:5px;width:70%;border-radius:3px}
.bth-panel{height:16px;border-radius:4px}
.bth-dot{height:9px;width:26px;border-radius:5px}
.bth-name{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-weight:600}
.bth-name span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bth-use{flex-shrink:0;font-size:11px;font-weight:500;color:color-mix(in srgb,var(--dsw-alias-state-business-primary) 60%,var(--dsw-alias-label-primary))}
.bth-by{font-size:11.5px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bth-more{display:flex;gap:4px;padding:0 6px 6px}
.bth-background{display:flex;flex-direction:column;gap:12px;padding-top:16px;border-top:1px solid var(--dsw-alias-border-l2)}
.bth-heading{margin:0;font-size:15px;font-weight:600}
.bth-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}
.bth-key{flex:0 0 72px;color:var(--dsw-alias-label-secondary);font-size:12px}
.bth-options{display:flex;flex-wrap:wrap;gap:6px}
.bth-option{padding:4px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-1);color:inherit;font:inherit;font-size:12px;cursor:pointer}
.bth-option:hover{background:var(--dsw-alias-interactive-bg-hover)}
.bth-option[aria-pressed=true]{border-color:var(--dsw-alias-state-business-primary);box-shadow:inset 0 0 0 1px var(--dsw-alias-state-business-primary)}
.bth-option:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
.bth-option:disabled{cursor:progress;opacity:.6}
.bth-row input[type=range]{flex:1 1 140px;max-width:260px;accent-color:var(--dsw-alias-state-business-primary)}
.bth-value{min-width:44px;font-size:12px;font-variant-numeric:tabular-nums}
.bth-hint{margin:-6px 0 0 84px;font-size:12px;color:var(--dsw-alias-label-secondary)}
/* Twice, to win over the color of the engine's button */
.bth-danger.bth-danger{color:var(--dsw-alias-state-error-primary)}
.bth-error{padding:8px 12px;border:1px solid var(--dsw-alias-state-error-primary);border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-state-error-primary)}
.bth-form{display:flex;flex-direction:column;gap:12px;font-size:13px;line-height:1.45}
.bth-form p{margin:0}
.bth-form label{display:flex;flex-direction:column;gap:5px;color:var(--dsw-alias-label-secondary);font-size:12px}
.bth-text{box-sizing:border-box;width:100%;min-height:110px;padding:8px 10px;resize:vertical;border:1px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.bth-found{display:flex;gap:12px;align-items:flex-start}
.bth-found .bth-picture{flex:0 0 150px}
.bth-found>div{min-width:0}
.bth-found .bth-by{white-space:normal}
.bth-notes{margin:4px 0 0;padding-left:18px;color:var(--dsw-alias-label-secondary);font-size:12px}
.bth-footer{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px}
`

export function addStyles(): () => void {
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS
  document.head.append(style)
  return () => { style.remove() }
}
