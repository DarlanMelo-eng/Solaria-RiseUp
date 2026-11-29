/** Carga fictícia opcional, exclusiva para solaria_final local. Não integra o startup. */
import { loadEnvConfig } from '@next/env';
import { randomBytes } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';

loadEnvConfig(process.cwd());

const id = (n: number) => `d3a00000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const valido = '2027-01-20';
const proximo = '2026-12-10';
const vencido = '2026-11-20';
const cumprido = '2026-11-18';
const nota = 'DADO FICTICIO - somente demonstracao academica.';

// PDF real, de uma página, com tabela xref e offsets em bytes. Apenas texto ASCII.
function pdfDemo(numero: number, titulo: string, validade: string): Buffer {
  const limpar = (s: string) => s.normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/[\\()]/g, '\\$&');
  const linhas = ['SOLARIA MANAGEMENT - DEMONSTRACAO', `Documento ficticio DEMO-${numero}`, titulo,
    `Validade simulada: ${validade}`, nota, 'Sem valor legal. Nenhum dado pessoal real.'];
  const stream = `BT /F1 16 Tf 50 770 Td (${limpar(linhas[0])}) Tj /F1 12 Tf ${linhas.slice(1).map(l => `0 -30 Td (${limpar(l)}) Tj`).join(' ')} ET\n`;
  const objetos = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objetos.forEach((objeto, i) => { offsets.push(Buffer.byteLength(pdf)); pdf += `${i + 1} 0 obj\n${objeto}\nendobj\n`; });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'ascii');
}

async function main() {
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (process.env.NODE_ENV === 'production' || !['postgres:', 'postgresql:'].includes(url.protocol)
      || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      || decodeURIComponent(url.pathname) !== '/solaria_final'
      || !process.argv.includes('--confirmar=solaria_final')) {
    throw new Error('Carga permitida somente no solaria_final local, fora de producao, com --confirmar=solaria_final.');
  }
  const { banco, pool } = await import('./index');
  const { usinas, licencas, manutencoes, usuarios, condicionantes, condicionanteCumprimentos, documentos, documentosConteudo } = await import('./schema');
  const { gerarHashSenha } = await import('../senhas');
  const { prepararArquivo } = await import('../armazenamento');
  const { hojeServidor } = await import('../fuso');
  const { usinaSchema, licencaSchema, manutencaoSchema, condicionanteSchema, documentoEnvioSchema } = await import('../../schemas/solar');
  const { criarUsuarioSchema, senhaSchema } = await import('../../schemas/autenticacao');
  try {
    if (hojeServidor() < cumprido) throw new Error('Data do computador anterior ao historico ficticio. Confira o relogio.');
    const contas = [
      { id: id(501), nome: 'Gestor Demo', email: 'gestor.demo@example.invalid', papel: 'gestor' as const },
      { id: id(502), nome: 'Consulta Demo', email: 'consulta.demo@example.invalid', papel: 'consulta' as const },
    ];
    const credenciais = contas.map(c => ({ ...c, senha: senhaSchema.parse(randomBytes(18).toString('base64url')) }));
    const hashes = await Promise.all(credenciais.map(c => gerarHashSenha(c.senha)));
    const inseriu = await banco.transaction(async tx => {
      const real = await tx.execute<{ banco: string }>(sql`SELECT current_database() AS banco`);
      if (real.rows[0]?.banco !== 'solaria_final') throw new Error('Banco conectado incorreto.');
      await tx.execute(sql`SELECT pg_advisory_xact_lock(19042912)`);
      const [existente] = await tx.select({ id: usinas.id }).from(usinas).where(eq(usinas.id, id(1)));
      if (existente) return false;
      const emailAdmin = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
      if (!emailAdmin) throw new Error('Defina SEED_ADMIN_EMAIL com o administrador existente.');
      const [admin] = await tx.select({ id: usuarios.id }).from(usuarios).where(and(eq(usuarios.email, emailAdmin), eq(usuarios.papel, 'admin'), eq(usuarios.ativo, true)));
      if (!admin) throw new Error('Administrador ativo nao encontrado. Use o seed original antes desta carga.');

      const nomes = ['Aurora', 'Horizonte', 'Mandacaru', 'Alvorada', 'Reserva'];
      const locais = ['Petrolina, PE', 'Juazeiro, BA', 'Mossoro, RN', 'Araripina, PE', 'Ouricuri, PE'];
      await tx.insert(usinas).values(nomes.map((nome, i) => ({ id: id(i + 1), ...usinaSchema.parse({ nome: `DEMO - Solaria ${nome}`, localizacao: locais[i], capacidadeKwp: 5000 + i * 2000, status: 'ativa' }) })));
      // Sem ON CONFLICT: qualquer colisão inesperada cancela a carga inteira, preservando dados existentes.
      await tx.insert(usuarios).values(contas.map((c, i) => ({ id: c.id, ...criarUsuarioSchema.parse(c), senhaHash: hashes[i] })));

      const lic = Array.from({ length: 10 }, (_, i) => ({ id: id(101 + i), ...licencaSchema.parse({
        usinaId: id(Math.floor(i / 2) + 1), tipo: i % 2 === 0 ? 'Licença de Operação Ambiental' : 'Licença de Instalação',
        emissor: 'Órgão ambiental fictício', numero: `DEMO-L${String(i + 1).padStart(2, '0')}`,
        dataValidade: [valido, proximo, vencido][i % 3], observacao: nota,
      }) }));
      await tx.insert(licencas).values(lic);

      const tarefas = ['Limpeza dos painéis', 'Inspeção de inversores', 'Laudo de aterramento', 'Inspeção de cabos', 'Revisão dos sensores', 'Inspeção de drenagem', 'Revisão preventiva', 'Inspeção de segurança', 'Conferência de equipamentos'];
      await tx.insert(manutencoes).values(tarefas.map((titulo, i) => {
        const status = (['pendente', 'em_andamento', 'concluida'] as const)[i % 3];
        return { id: id(201 + i), ...manutencaoSchema.parse({ usinaId: id(Math.floor(i / 2) + 1), titulo: `DEMO - ${titulo}`, responsavel: 'Equipe técnica fictícia', prazo: [proximo, valido, vencido][i % 3], prioridade: ['alta', 'media', 'baixa'][i % 3], status }), concluidaEm: status === 'concluida' ? cumprido : null };
      }));

      const descricoes = ['Monitoramento de efluentes', 'Relatório de inspeção ambiental', 'Controle de resíduos', 'Registro de recuperação vegetal', 'Relatório de ruído', 'Relatório de monitoramento mensal', 'Vistoria de área protegida', 'Verificação de drenagem'];
      const conds = descricoes.map((descricao, i) => {
        const base = condicionanteSchema.parse({ licencaId: lic[i].id, codigo: `DEMO-C${i + 1}`, descricao, categoria: ['monitoramento', 'relatorio', 'operacional', 'compensacao'][i % 4], responsavel: 'Equipe ambiental fictícia', periodicidade: i === 5 ? 'mensal' : 'unica', prazo: [proximo, valido, vencido][i % 3], status: i === 1 ? 'em_andamento' : 'pendente', observacao: nota });
        if (i === 3) return { id: id(301 + i), ...base, prazo: vencido, prazoInicial: vencido, ciclo: 1, status: 'cumprida' as const, ultimoCumprimentoEm: cumprido };
        if (i === 5) return { id: id(301 + i), ...base, prazoInicial: '2026-11-10', prazo: proximo, ciclo: 1, status: 'pendente' as const, ultimoCumprimentoEm: '2026-11-09' };
        return { id: id(301 + i), ...base, prazoInicial: base.prazo };
      });
      await tx.insert(condicionantes).values(conds);
      await tx.insert(condicionanteCumprimentos).values([
        { id: id(601), condicionanteId: conds[3].id, calendario: 1, ciclo: 0, prazoReferencia: vencido, cumpridaEm: cumprido, registradoPor: admin.id, observacao: nota },
        { id: id(602), condicionanteId: conds[5].id, calendario: 1, ciclo: 0, prazoReferencia: '2026-11-10', cumpridaEm: '2026-11-09', registradoPor: admin.id, observacao: nota },
      ]);

      const titulos = ['Licença ambiental', 'Laudo de inspeção', 'Relatório ambiental', 'Comprovante de cumprimento', 'Laudo de segurança', 'Relatório mensal', 'Licença de instalação', 'Comprovante de vistoria', 'Documento histórico da unidade'];
      for (let i = 0; i < titulos.length; i++) {
        const validade = [valido, proximo, vencido][i % 3];
        const campos = documentoEnvioSchema.parse({ usinaId: lic[i].usinaId, licencaId: lic[i].id,
          condicionanteId: i < 8 ? conds[i].id : undefined, titulo: `DEMO - ${titulos[i]}`, tipo: ['licenca', 'laudo', 'relatorio', 'comprovante'][i % 4], validade });
        const bytes = pdfDemo(i + 1, campos.titulo, validade);
        const arquivo = prepararArquivo({ nome: `DEMO-D${i + 1}.pdf`, bytes });
        if (!arquivo.ok) throw new Error(arquivo.erro);
        const { mime, nomeArquivo, tamanhoBytes, sha256 } = arquivo;
        await tx.insert(documentos).values({ id: id(401 + i), ...campos, mime, nomeArquivo, tamanhoBytes, sha256, enviadoPor: admin.id });
        await tx.insert(documentosConteudo).values({ documentoId: id(401 + i), dados: bytes });
      }
      // A unidade de reserva foi populada enquanto ativa; só agora passa a inativa, com histórico somente leitura.
      await tx.update(usinas).set({ status: 'inativa' }).where(eq(usinas.id, id(5)));
      return true;
    });
    if (!inseriu) { console.info('Carga DEMO ja identificada. Nada alterado; contas e senhas preservadas.'); return; }
    console.info('Carga DEMO concluida: 5 usinas, 10 licencas, 8 condicionantes, 2 cumprimentos, 9 documentos PDF, 9 manutencoes e 2 novas contas. Admin existente preservado.');
    console.info('Credenciais novas (guarde em local privado; nao publique):');
    for (const c of credenciais) console.info(`${c.papel}: ${c.email} | senha: ${c.senha}`);
  } finally { await pool.end(); }
}
main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : 'Falha na carga de demonstracao'); process.exitCode = 1; });
