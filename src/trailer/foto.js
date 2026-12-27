// folha de fotos para conferir uma cena: junta vários quadros numa imagem e manda para a pasta do estúdio
export async function folha(nome, quadros, { cols = 3, w = 1920, q = 0.85 } = {}) {
  const cv = document.querySelector('canvas'), cw = Math.floor(w / cols), ch = Math.round(cw * 1080 / 1920), rows = Math.ceil(quadros.length / cols);
  const c = document.createElement('canvas'); c.width = cw * cols; c.height = ch * rows; const x = c.getContext('2d');
  for (let i = 0; i < quadros.length; i++) { const rot = await quadros[i](); x.drawImage(cv, (i % cols) * cw, Math.floor(i / cols) * ch, cw, ch); if (rot) { x.fillStyle = '#fff'; x.font = 'bold 15px sans-serif'; x.shadowColor = '#000'; x.shadowBlur = 4; x.fillText(rot, (i % cols) * cw + 8, Math.floor(i / cols) * ch + 20); } }
  const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', q)); await fetch('/__out/' + nome + '.jpg', { method: 'POST', body: b }); return nome;
}
