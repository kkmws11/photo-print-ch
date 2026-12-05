import type { LayoutDefinition } from '@photo-booth/shared';
export interface Catalog { layouts:LayoutDefinition[]; }
let catalogPromise:Promise<Catalog>|undefined;
/**
 * The catalogue carries the booth's one and only layout: four photos stacked in
 * a vertical strip. The picker used to hide a few layouts from the guest, which
 * left `config.json` pointing at a layout nobody could see; with a single
 * layout there is nothing to hide and nothing to choose.
 */
export const loadCatalog=()=>{catalogPromise??=fetch('/catalog.json',{cache:'no-cache'}).then(async response=>{if(!response.ok)throw new Error('Layout and asset catalog could not be loaded.');return await response.json() as Catalog;});return catalogPromise;};
export const formatBytes=(bytes:number)=>{if(!bytes)return '0 B';const units=['B','KB','MB','GB','TB'];const i=Math.min(units.length-1,Math.floor(Math.log(bytes)/Math.log(1024)));return `${(bytes/1024**i).toFixed(i>1?1:0)} ${units[i]}`;};
