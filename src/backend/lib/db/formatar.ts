import type { Atividade, Condicionante, CumprimentoCondicionante, Documento, Licenca, Manutencao, Usina } from '@/shared/types/solar';
import { atividades, condicionanteCumprimentos, condicionantes, documentos, licencas, manutencoes, usinas } from './schema';

type Registro<T extends { $inferSelect: object }> = T['$inferSelect'];
export const formatarUsina = (u: Registro<typeof usinas>): Usina => ({ ...u });
export const formatarLicenca = (l: Registro<typeof licencas>): Licenca => ({ ...l, observacao: l.observacao ?? undefined });
export const formatarManutencao = (m: Registro<typeof manutencoes>): Manutencao => ({ ...m, concluidaEm: m.concluidaEm ?? undefined });
export const formatarAtividade = (a: Registro<typeof atividades>): Atividade => ({ id: a.id, em: a.em.toISOString(), usuario: a.usuario, descricao: a.descricao });
export const formatarCondicionante = (c: Registro<typeof condicionantes>): Condicionante => ({
  ...c,
  ultimoCumprimentoEm: c.ultimoCumprimentoEm ?? undefined,
  observacao: c.observacao ?? undefined,
  criadoEm: c.criadoEm.toISOString(),
  atualizadoEm: c.atualizadoEm.toISOString(),
});
type LinhaCumprimento = Registro<typeof condicionanteCumprimentos> & { registradoPorNome: string; canceladoPorNome: string | null };
export const formatarCumprimento = (c: LinhaCumprimento): CumprimentoCondicionante => ({
  id: c.id, condicionanteId: c.condicionanteId, calendario: c.calendario, ciclo: c.ciclo,
  prazoReferencia: c.prazoReferencia, cumpridaEm: c.cumpridaEm, observacao: c.observacao ?? undefined,
  registradoPor: c.registradoPor, registradoPorNome: c.registradoPorNome, registradoEm: c.registradoEm.toISOString(),
  canceladoEm: c.canceladoEm?.toISOString(), canceladoPor: c.canceladoPor ?? undefined,
  canceladoPorNome: c.canceladoPorNome ?? undefined, motivoCancelamento: c.motivoCancelamento ?? undefined,
});

export const formatarDocumento = (d: Registro<typeof documentos> & { enviadoPorNome: string }): Documento => ({
  id: d.id, usinaId: d.usinaId, licencaId: d.licencaId ?? undefined, condicionanteId: d.condicionanteId ?? undefined,
  titulo: d.titulo, tipo: d.tipo, nomeArquivo: d.nomeArquivo, mime: d.mime as Documento['mime'],
  tamanhoBytes: d.tamanhoBytes, sha256: d.sha256, validade: d.validade ?? undefined,
  enviadoPor: d.enviadoPor, enviadoPorNome: d.enviadoPorNome,
  criadoEm: d.criadoEm.toISOString(), atualizadoEm: d.atualizadoEm.toISOString(),
});
