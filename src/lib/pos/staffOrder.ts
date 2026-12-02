// Garzón que está usando el POS: el usuario con sesión (cuenta del equipo o dueño) se
// cruza por nombre con los garzones configurados en el POS, para mostrarlo primero y
// dejarlo elegido al abrir una mesa.

const norm = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** Nombre del garzón que corresponde al usuario con sesión, o null si ninguno calza. */
export function matchStaffName(names: string[], userName: string | null | undefined): string | null {
  if (!userName?.trim() || !names.length) return null
  const u = norm(userName)
  const uFirst = u.split(' ')[0]
  // 1) Nombre completo igual  2) el garzón se llama como el nombre de pila del usuario
  // 3) mismo nombre de pila (ej. "Camila R." ↔ "Camila Rojas"), solo si es único.
  const exact = names.find((n) => norm(n) === u)
  if (exact) return exact
  const byFirst = names.find((n) => norm(n) === uFirst)
  if (byFirst) return byFirst
  const sameFirst = names.filter((n) => norm(n).split(' ')[0] === uFirst)
  return sameFirst.length === 1 ? sameFirst[0] : null
}

/** La lista con el garzón del usuario con sesión primero (el resto, en el mismo orden). */
export function staffFirst(names: string[], userName: string | null | undefined): { names: string[]; me: string | null } {
  const me = matchStaffName(names, userName)
  return { names: me ? [me, ...names.filter((n) => n !== me)] : names, me }
}
