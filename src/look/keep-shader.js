// Cópia de material com shader próprio: three.js NÃO copia onBeforeCompile/customProgramCacheKey no clone(), e a cópia
// vira um material comum (aparência errada + shader novo compilando no meio do jogo = travada).
//   keepShader(material)  → o mesmo material, com clone() que leva o shader junto
export function keepShader(m) {
  m.clone = function () {
    const c = new this.constructor().copy(this);
    c.onBeforeCompile = this.onBeforeCompile; c.customProgramCacheKey = this.customProgramCacheKey;
    return keepShader(c);
  };
  return m;
}
