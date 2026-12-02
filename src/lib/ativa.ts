/** Situações em que o cliente não recebe nesta semana. */
const INATIVOS = ["pulada", "suspensa_atraso"];
export const estaAtiva = (status: string) => !INATIVOS.includes(status);
