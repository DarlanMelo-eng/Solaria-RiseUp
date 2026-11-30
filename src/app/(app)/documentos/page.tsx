'use client';
import { useSearchParams } from 'next/navigation';
import { DocumentosView } from '@/frontend/components/documentos-view';
import { PageHeader } from '@/frontend/components/ui';
import { FILTROS_VALIDADE } from '@/shared/utils/documentos';

export default function PaginaDocumentos() {
  const parametros = useSearchParams();
  const v = parametros.get('validade');
  return (
    <>
      <PageHeader titulo="Documentos" descricao="Licenças, laudos, relatórios e comprovantes das usinas, guardados com verificação de integridade." />
      {/* `key`: ao chegar por um atalho de outra licença ou condicionante, os filtros recomeçam a partir da URL. */}
      <DocumentosView key={parametros.toString()} licencaInicial={parametros.get('licenca') ?? ''} condicionanteInicial={parametros.get('condicionante') ?? ''}
        validadeInicial={FILTROS_VALIDADE.find((x) => x === v) ?? ''} />
    </>
  );
}
