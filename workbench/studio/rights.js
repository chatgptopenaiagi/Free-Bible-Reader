/** Apply the edition's current export rule to excerpts saved outside the reader. */
export function restrictedSource(catalog,block){
  const id=block?.edition_id||block?.source?.edition_id;
  if(!id)return false;
  const edition=catalog?.editions?.find(e=>e.id===id);
  // A personal snapshot may outlive the installation it came from.
  return id.toLowerCase()==='romcor'||!edition||edition.metadata?.export_allowed===false;
}
export function flagExcerpt(node,catalog,blocks){
  if(blocks.some(block=>restrictedSource(catalog,block)))node.dataset.restricted='true';
  else delete node.dataset.restricted;
  return node;
}
