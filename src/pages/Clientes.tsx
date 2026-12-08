import React, { useState, useEffect, useMemo } from 'react';
import { Building2, Save, Lightbulb, Filter, Pencil, Hash, Trash2, Loader2, Tag, Compass, FileCheck, ShieldCheck, FlaskConical, CheckCircle2, Calendar, ArrowUpDown, ArrowUp, ArrowDown, Archive, RotateCcw } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { logActivity } from '../lib/logger';
import { useAuth } from '../contexts/AuthContext';
import { 
  Client, 
  REGIMES_CONFIG, 
  SEGMENTOS_POR_REGIME, 
  getRegimeFromSegmento, 
  RegimeEnum,
  TipoContratoEnum,
  StatusClienteEnum,
  isClientArchived
} from '../types';
import { formatCNPJ, formatCNAE, cleanDigits, cn } from '../lib/utils';
import { archiveClient, reactivateClient } from '../lib/clientArchive';
import ArchiveClientModal from '../components/ArchiveClientModal';
import PageHeroBanner from '../components/PageHeroBanner';

export type SortField = 'data_kickoff' | 'razao_social' | 'cnpj' | 'tipo_contrato' | 'status_cliente' | 'regime' | 'segmento';
export type SortOrder = 'asc' | 'desc';

export default function Clientes() {
  const { getUserName } = useAuth();
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [contratoFilter, setContratoFilter] = useState<'todos' | TipoContratoEnum>('todos');
  const [statusFilter, setStatusFilter] = useState<'todos' | StatusClienteEnum>('todos');
  const [archivingClient, setArchivingClient] = useState<Client | null>(null);
  
  // Ordenação (pré-ordenado por data_kickoff asc)
  const [sortField, setSortField] = useState<SortField>('data_kickoff');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');

  // Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tipoContrato, setTipoContrato] = useState<TipoContratoEnum>('recorrente');
  const [statusCliente, setStatusCliente] = useState<StatusClienteEnum>('ativo');
  const [cnpj, setCnpj] = useState('');
  const [nomeGrupo, setNomeGrupo] = useState('');
  const [razaoSocial, setRazaoSocial] = useState('');
  const [cnaePrincipal, setCnaePrincipal] = useState('');
  const [segmento, setSegmento] = useState<string>('');
  const [dataKickoff, setDataKickoff] = useState('');
  const [observacao, setObservacao] = useState('');
  const [fasesContratadas, setFasesContratadas] = useState<{ fase_1: boolean; fase_2: boolean; fase_3: boolean }>({
    fase_1: true,
    fase_2: true,
    fase_3: true
  });

  const fetchClients = async () => {
    try {
      setLoading(true);
      setError(null);
      const { data, error: fetchErr } = await supabase
        .from('clients')
        .select('*')
        .order('created_at', { ascending: false });

      if (fetchErr) throw fetchErr;
      setClients(data || []);
    } catch (err: any) {
      console.error('Erro ao buscar clientes:', err);
      setError('Falha ao carregar lista de clientes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchClients();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const formattedCnpj = formatCNPJ(cnpj);
    const formattedCnae = formatCNAE(cnaePrincipal);
    const cnpjDigits = cleanDigits(formattedCnpj);
    const cnaeDigits = cleanDigits(formattedCnae);

    if (!cnpjDigits || !razaoSocial.trim() || !cnaeDigits || !segmento) {
      alert('Por favor, preencha todos os campos obrigatórios.');
      return;
    }

    if (cnpjDigits.length !== 14) {
      alert('CNPJ inválido: o CNPJ deve conter exatamente 14 dígitos.');
      return;
    }

    if (cnaeDigits.length !== 7) {
      alert('CNAE inválido: o CNAE deve conter exatamente 7 dígitos.');
      return;
    }

    const computedRegime = getRegimeFromSegmento(segmento);
    const fasesDesabilitadasObj = {
      fase_1: !fasesContratadas.fase_1,
      fase_2: !fasesContratadas.fase_2,
      fase_3: !fasesContratadas.fase_3
    };

    try {
      setSaving(true);
      if (editingId) {
        const currentClient = clients.find(c => c.id === editingId);
        const wasArchived = isClientArchived(currentClient);
        const willArchive = statusCliente === 'arquivado';

        const { error: updateErr } = await supabase
          .from('clients')
          .update({
            cnpj: formattedCnpj,
            nome_grupo: nomeGrupo.trim() || null,
            razao_social: razaoSocial.trim(),
            cnae_principal: formattedCnae,
            segmento: segmento.trim(),
            regime: computedRegime,
            tipo_contrato: tipoContrato,
            data_kickoff: dataKickoff || null,
            observacao: observacao.trim() || null,
            updated_at: new Date().toISOString()
          })
          .eq('id', editingId);

        if (updateErr) throw updateErr;

        // Atualizar fases desabilitadas no pipeline de workflow
        const { data: existingPipe } = await supabase
          .from('workflow_pipelines')
          .select('id, fases_desabilitadas')
          .eq('client_id', editingId)
          .eq('fase_grupo', 'fase_1')
          .maybeSingle();

        if (existingPipe) {
          await supabase
            .from('workflow_pipelines')
            .update({ fases_desabilitadas: fasesDesabilitadasObj, updated_at: new Date().toISOString() })
            .eq('id', existingPipe.id);
        } else {
          await supabase
            .from('workflow_pipelines')
            .insert({
              client_id: editingId,
              fase_grupo: 'fase_1',
              status: 'iniciado',
              etapa_atual: 1,
              mensagem_info: 'Fase 1 - Diagnóstico iniciada automaticamente.',
              fases_desabilitadas: fasesDesabilitadasObj
            });
        }

        if (!wasArchived && willArchive) {
          await archiveClient({
            client: { id: editingId, razao_social: razaoSocial.trim(), cnpj: formattedCnpj },
            userName: getUserName(),
            completeOpenTasks: true
          });
        } else if (wasArchived && !willArchive) {
          await reactivateClient({
            client: { id: editingId, razao_social: razaoSocial.trim(), cnpj: formattedCnpj },
            userName: getUserName()
          });
        } else {
          await logActivity({
            titulo: 'Cliente Atualizado',
            descricao: `Os dados e fases contratadas do cliente ${razaoSocial.trim()} (CNPJ: ${formattedCnpj}) foram atualizados`,
            tipo_log: 'info',
            client_id: editingId,
            usuario_nome: getUserName()
          });
        }
      } else {
        const existingByCnpj = clients.find(c => cleanDigits(c.cnpj) === cnpjDigits);
        if (existingByCnpj) {
          if (isClientArchived(existingByCnpj)) {
            const shouldReactivate = confirm(
              `O CNPJ ${formattedCnpj} (${existingByCnpj.razao_social}) já existe no sistema como ARQUIVADO.\n\nDeseja reativar este cliente mantendo todo o histórico anterior?`
            );
            if (shouldReactivate) {
              await reactivateClient({ client: existingByCnpj, userName: getUserName() });
              resetForm();
              fetchClients();
            }
            return;
          }
          alert(`Já existe um cliente ativo cadastrado com o CNPJ ${formattedCnpj} (${existingByCnpj.razao_social}).`);
          return;
        }

        const { data: inserted, error: insertErr } = await supabase
          .from('clients')
          .insert({
            cnpj: formattedCnpj,
            nome_grupo: nomeGrupo.trim() || null,
            razao_social: razaoSocial.trim(),
            cnae_principal: formattedCnae,
            segmento: segmento.trim(),
            regime: computedRegime,
            tipo_contrato: tipoContrato,
            status_poc: tipoContrato === 'poc' ? 'em_andamento' : null,
            status_cliente: 'ativo',
            data_kickoff: dataKickoff || null,
            observacao: observacao.trim() || null
          })
          .select()
          .single();

        if (insertErr) throw insertErr;

        if (inserted?.id) {
          const { error: pipeErr } = await supabase
            .from('workflow_pipelines')
            .insert({
              client_id: inserted.id,
              fase_grupo: tipoContrato === 'poc' ? 'fase_poc' : 'fase_1',
              status: 'iniciado',
              etapa_atual: 1,
              mensagem_info: tipoContrato === 'poc' ? 'Esteira de POC iniciada.' : 'Fase 1 - Diagnóstico iniciada automaticamente ao cadastrar cliente.',
              mes_referencia: null,
              caminhos_rede_etapas: {},
              observacoes_etapas: {},
              fases_desabilitadas: fasesDesabilitadasObj
            });

          if (pipeErr) console.error('Erro ao criar esteira automática:', pipeErr);
        }

        await logActivity({
          titulo: 'Cliente Cadastrado',
          descricao: `Novo cliente ${razaoSocial.trim()} (${tipoContrato === 'poc' ? 'POC' : 'Recorrente'}) cadastrado com sucesso`,
          tipo_log: 'success',
          client_id: inserted?.id,
          usuario_nome: getUserName()
        });
      }

      resetForm();
      fetchClients();
    } catch (err: unknown) {
      console.error('Erro ao salvar cliente:', err);
      const msg = err instanceof Error ? err.message : String(err);
      alert('Erro ao salvar cliente: ' + (msg || 'Verifique os dados'));
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = async (client: Client) => {
    setEditingId(client.id);
    setTipoContrato(client.tipo_contrato || 'recorrente');
    setStatusCliente(isClientArchived(client) ? 'arquivado' : 'ativo');
    setCnpj(formatCNPJ(client.cnpj));
    setNomeGrupo(client.nome_grupo || '');
    setRazaoSocial(client.razao_social);
    setCnaePrincipal(formatCNAE(client.cnae_principal));
    setSegmento(client.segmento);
    setDataKickoff(client.data_kickoff || '');
    setObservacao(client.observacao || '');

    // Buscar fases desabilitadas existentes no pipeline
    const { data: pipe } = await supabase
      .from('workflow_pipelines')
      .select('fases_desabilitadas')
      .eq('client_id', client.id)
      .eq('fase_grupo', 'fase_1')
      .maybeSingle();

    const dis = (pipe?.fases_desabilitadas || {}) as Record<string, boolean>;
    setFasesContratadas({
      fase_1: !dis['fase_1'],
      fase_2: !dis['fase_2'],
      fase_3: !dis['fase_3']
    });
  };

  const handleDelete = async (id: string) => {
    const clientObj = clients.find(c => c.id === id);
    if (!confirm(`Tem certeza que deseja excluir o cliente ${clientObj?.razao_social || ''}?`)) return;
    try {
      const { error: delErr } = await supabase
        .from('clients')
        .delete()
        .eq('id', id);

      if (delErr) throw delErr;

      await logActivity({
        titulo: 'Cliente Removido',
        descricao: `O cliente ${clientObj?.razao_social || ''} foi excluído do sistema`,
        tipo_log: 'error',
        usuario_nome: getUserName()
      });

      fetchClients();
    } catch (err: any) {
      console.error('Erro ao deletar cliente:', err);
      alert('Erro ao deletar cliente: ' + err.message);
    }
  };

  const handleConfirmArchive = async ({
    dataCancelamento,
    motivoCancelamento,
    completeOpenTasks
  }: {
    dataCancelamento: string;
    motivoCancelamento: string;
    completeOpenTasks: boolean;
  }) => {
    if (!archivingClient) return;
    await archiveClient({
      client: archivingClient,
      dataCancelamento,
      motivoCancelamento,
      userName: getUserName(),
      completeOpenTasks
    });
    fetchClients();
  };

  const handleReactivate = async (client: Client) => {
    if (!confirm(`Deseja reativar o cliente ${client.razao_social}? Ele voltará a aparecer nos fluxos operacionais.`)) return;
    try {
      await reactivateClient({ client, userName: getUserName() });
      fetchClients();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert('Erro ao reativar cliente: ' + msg);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setTipoContrato('recorrente');
    setStatusCliente('ativo');
    setCnpj('');
    setNomeGrupo('');
    setRazaoSocial('');
    setCnaePrincipal('');
    setSegmento('');
    setDataKickoff('');
    setObservacao('');
    setFasesContratadas({ fase_1: true, fase_2: true, fase_3: true });
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  const processedClients = useMemo(() => {
    const filtered = clients.filter(c => {
      const cTipo = c.tipo_contrato || 'recorrente';
      if (contratoFilter !== 'todos' && cTipo !== contratoFilter) return false;

      const cStatus: StatusClienteEnum = isClientArchived(c) ? 'arquivado' : 'ativo';
      if (statusFilter !== 'todos' && cStatus !== statusFilter) return false;

      const searchLower = search.toLowerCase();
      const regimeKey = c.regime || getRegimeFromSegmento(c.segmento);
      const regimeLabel = REGIMES_CONFIG[regimeKey as RegimeEnum]?.shortLabel || '';

      return (
        c.razao_social.toLowerCase().includes(searchLower) ||
        c.cnpj.includes(search) ||
        (c.nome_grupo && c.nome_grupo.toLowerCase().includes(searchLower)) ||
        c.segmento.toLowerCase().includes(searchLower) ||
        regimeLabel.toLowerCase().includes(searchLower)
      );
    });

    return [...filtered].sort((a, b) => {
      let valueA: any = a[sortField];
      let valueB: any = b[sortField];

      if (sortField === 'status_cliente') {
        valueA = isClientArchived(a) ? 'arquivado' : 'ativo';
        valueB = isClientArchived(b) ? 'arquivado' : 'ativo';
      }

      // Caso especial para data_kickoff: nulos por último
      if (sortField === 'data_kickoff') {
        if (!valueA && !valueB) return 0;
        if (!valueA) return 1;
        if (!valueB) return -1;
      }

      if (sortField === 'regime') {
        valueA = REGIMES_CONFIG[(a.regime || getRegimeFromSegmento(a.segmento)) as RegimeEnum]?.shortLabel || '';
        valueB = REGIMES_CONFIG[(b.regime || getRegimeFromSegmento(b.segmento)) as RegimeEnum]?.shortLabel || '';
      }

      if (typeof valueA === 'string') {
        const res = valueA.localeCompare(valueB || '');
        return sortOrder === 'asc' ? res : -res;
      }

      if (valueA < valueB) return sortOrder === 'asc' ? -1 : 1;
      if (valueA > valueB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });
  }, [clients, contratoFilter, statusFilter, search, sortField, sortOrder]);

  return (
    <div className="flex flex-col w-full gap-6 relative">
      <PageHeroBanner
        icon={Building2}
        badge="Carteira de Clientes"
        title="Gestão de Clientes"
        description={
          <>
            Cadastre e gerencie a carteira de clientes categorizada por <strong>Regime Tributário</strong>, <strong>Segmento</strong> e <strong>Tipo de Contrato</strong>.
          </>
        }
        rightContent={
          <div className="grid grid-cols-3 gap-3 bg-white/10 backdrop-blur-md px-4 py-3 rounded-2xl border border-white/10">
            <div className="flex flex-col">
              <span className="text-[10px] uppercase font-bold text-slate-300 tracking-wider">Ativos</span>
              <span className="text-xl font-black text-white leading-tight">
                {clients.filter(c => !isClientArchived(c)).length}
              </span>
            </div>
            <div className="flex flex-col border-l border-white/10 pl-3">
              <span className="text-[10px] uppercase font-bold text-indigo-300 tracking-wider">Recorrentes</span>
              <span className="text-xl font-black text-indigo-200 leading-tight">
                {clients.filter(c => !isClientArchived(c) && c.tipo_contrato !== 'poc').length}
              </span>
            </div>
            <div className="flex flex-col border-l border-white/10 pl-3">
              <span className="text-[10px] uppercase font-bold text-amber-300 tracking-wider">POC</span>
              <span className="text-xl font-black text-amber-200 leading-tight">
                {clients.filter(c => !isClientArchived(c) && c.tipo_contrato === 'poc').length}
              </span>
            </div>
          </div>
        }
      />

      {/* Top Section: Form Card (Novo Cadastro / Editar) */}
      <div className="w-full bg-[#f2ecf4] rounded-2xl shadow-sm p-6 relative overflow-hidden group">
        <div className="absolute top-0 right-0 w-48 h-48 bg-indigo-200/40 rounded-full blur-3xl -mr-20 -mt-20 transition-transform group-hover:scale-150 duration-700 ease-in-out"></div>
        
        <div className="flex items-center justify-between mb-6 relative z-10">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-indigo-600" />
            {editingId ? 'Editar Cliente' : 'Novo Cadastro de Cliente'}
          </h2>
          {editingId && (
            <button 
              type="button" 
              onClick={resetForm} 
              className="text-xs font-semibold text-indigo-700 hover:text-indigo-900 underline bg-indigo-100/60 px-3 py-1 rounded-lg transition-colors cursor-pointer"
            >
              Cancelar Edição
            </button>
          )}
        </div>
        
        <form onSubmit={handleSave} className="flex flex-col gap-5 relative z-10">
          {/* Row 0: Tipo de Contrato / Destino do Cliente */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
              <span>Tipo de Contrato / Esteira Alvo *</span>
              <span className="text-[11px] font-normal text-slate-500">Defina se o cliente é Recorrente (Contrato Fechado) ou Prova de Conceito (POC)</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setTipoContrato('recorrente')}
                className={cn(
                  "p-3 rounded-xl border text-left flex items-center justify-between transition-all cursor-pointer",
                  tipoContrato === 'recorrente'
                    ? "bg-indigo-600 text-white border-indigo-700 shadow-xs font-bold"
                    : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                )}
              >
                <div className="flex items-center gap-2.5">
                  <Building2 className="w-4 h-4" />
                  <div>
                    <div className="text-xs font-bold">Cliente Recorrente</div>
                    <div className={cn("text-[10px]", tipoContrato === 'recorrente' ? "text-indigo-100" : "text-slate-400")}>Contrato Fechado (Fluxo Contínuo)</div>
                  </div>
                </div>
                {tipoContrato === 'recorrente' && <CheckCircle2 className="w-4 h-4 text-white" />}
              </button>

              <button
                type="button"
                onClick={() => setTipoContrato('poc')}
                className={cn(
                  "p-3 rounded-xl border text-left flex items-center justify-between transition-all cursor-pointer",
                  tipoContrato === 'poc'
                    ? "bg-amber-600 text-white border-amber-700 shadow-xs font-bold"
                    : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                )}
              >
                <div className="flex items-center gap-2.5">
                  <FlaskConical className="w-4 h-4" />
                  <div>
                    <div className="text-xs font-bold">Prova de Conceito (POC)</div>
                    <div className={cn("text-[10px]", tipoContrato === 'poc' ? "text-amber-100" : "text-slate-400")}>Pré-Vendas / Amostragem em Teste</div>
                  </div>
                </div>
                {tipoContrato === 'poc' && <CheckCircle2 className="w-4 h-4 text-white" />}
              </button>
            </div>
          </div>

          {/* Row 1: CNPJ, Nome do Grupo, CNAE */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-slate-600" htmlFor="cnpj">CNPJ *</label>
              <input 
                type="text" 
                id="cnpj" 
                placeholder="00.000.000/0000-00" 
                maxLength={18}
                value={cnpj}
                onChange={(e) => setCnpj(formatCNPJ(e.target.value))}
                required
                className="w-full h-10 px-4 rounded-xl bg-white border border-transparent text-sm text-slate-900 focus:outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 transition-all shadow-2xs font-mono" 
              />
            </div>
            
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-slate-600" htmlFor="nome_grupo">Nome do Grupo (Opcional)</label>
              <input 
                type="text" 
                id="nome_grupo" 
                placeholder="Ex: Grupo Alpha" 
                value={nomeGrupo}
                onChange={(e) => setNomeGrupo(e.target.value)}
                className="w-full h-10 px-4 rounded-xl bg-white border border-transparent text-sm text-slate-900 focus:outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 transition-all shadow-2xs" 
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-slate-600" htmlFor="cnae">CNAE Principal *</label>
              <div className="relative">
                <input 
                  type="text" 
                  id="cnae" 
                  placeholder="0000-0/00" 
                  maxLength={9}
                  value={cnaePrincipal}
                  onChange={(e) => setCnaePrincipal(formatCNAE(e.target.value))}
                  required
                  className="w-full h-10 px-4 rounded-xl bg-white border border-transparent text-sm text-slate-900 focus:outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 transition-all shadow-2xs font-mono" 
                />
                <Hash className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              </div>
            </div>
          </div>
          
          {/* Row 2: Razão Social, Segmento & Regime e Data de Kick off */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-slate-600" htmlFor="razao_social">Razão Social *</label>
              <input 
                type="text" 
                id="razao_social" 
                placeholder="Razão Social Completa S.A." 
                value={razaoSocial}
                onChange={(e) => setRazaoSocial(e.target.value)}
                required
                className="w-full h-10 px-4 rounded-xl bg-white border border-transparent text-sm text-slate-900 focus:outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 transition-all shadow-2xs" 
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-slate-600" htmlFor="data_kickoff">Data do Kick-off</label>
              <div className="relative">
                <input 
                  type="date" 
                  id="data_kickoff" 
                  value={dataKickoff}
                  onChange={(e) => setDataKickoff(e.target.value)}
                  className="w-full h-10 px-4 rounded-xl bg-white border border-transparent text-sm text-slate-900 focus:outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 transition-all shadow-2xs cursor-pointer" 
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-slate-600" htmlFor="segmento">Segmento & Regime Tributário *</label>
              <select 
                id="segmento" 
                value={segmento}
                onChange={(e) => setSegmento(e.target.value)}
                required
                className="w-full h-10 px-3 rounded-xl bg-white border border-transparent text-xs text-slate-900 focus:outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 transition-all cursor-pointer shadow-2xs font-semibold"
              >
                <option value="" disabled>Selecione um segmento por regime...</option>
                {SEGMENTOS_POR_REGIME.map((grupo) => (
                  <optgroup key={grupo.regime} label={`── ${grupo.label} ──`}>
                    {grupo.segmentos.map((seg) => (
                      <option key={seg} value={seg}>
                        {seg}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {segmento && (
                <div className="mt-0.5 flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">Regime Detectado:</span>
                  <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${REGIMES_CONFIG[getRegimeFromSegmento(segmento)].badgeBg} ${REGIMES_CONFIG[getRegimeFromSegmento(segmento)].badgeText} ${REGIMES_CONFIG[getRegimeFromSegmento(segmento)].badgeBorder}`}>
                    {REGIMES_CONFIG[getRegimeFromSegmento(segmento)].shortLabel}
                  </span>
                </div>
              )}
            </div>
          </div>
          {/* Row 3: Fases Contratadas pelo Cliente */}
          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
              <span>Fases Contratadas pelo Cliente *</span>
              <span className="text-[11px] font-normal text-slate-500">Selecione quais fases do fluxo de trabalho foram contratadas</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setFasesContratadas(prev => ({ ...prev, fase_1: !prev.fase_1 }))}
                className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer ${
                  fasesContratadas.fase_1
                    ? 'bg-indigo-50/90 border-indigo-300 text-indigo-950 shadow-2xs'
                    : 'bg-white/80 border-slate-200 text-slate-400 opacity-60 hover:opacity-80'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Compass className={`w-4 h-4 ${fasesContratadas.fase_1 ? 'text-indigo-600' : 'text-slate-400'}`} />
                  <div>
                    <div className="text-xs font-bold">Fase 1</div>
                    <div className="text-[10px] text-slate-500 font-medium">Diagnóstico</div>
                  </div>
                </div>
                <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                  fasesContratadas.fase_1 ? 'bg-indigo-600 text-white border-indigo-700' : 'bg-slate-200 text-slate-600 border-slate-300'
                }`}>
                  {fasesContratadas.fase_1 ? 'Contratada' : 'N/A'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setFasesContratadas(prev => ({ ...prev, fase_2: !prev.fase_2 }))}
                className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer ${
                  fasesContratadas.fase_2
                    ? 'bg-blue-50/90 border-blue-300 text-blue-950 shadow-2xs'
                    : 'bg-white/80 border-slate-200 text-slate-400 opacity-60 hover:opacity-80'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <FileCheck className={`w-4 h-4 ${fasesContratadas.fase_2 ? 'text-blue-600' : 'text-slate-400'}`} />
                  <div>
                    <div className="text-xs font-bold">Fase 2</div>
                    <div className="text-[10px] text-slate-500 font-medium">Plano de Ação</div>
                  </div>
                </div>
                <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                  fasesContratadas.fase_2 ? 'bg-blue-600 text-white border-blue-700' : 'bg-slate-200 text-slate-600 border-slate-300'
                }`}>
                  {fasesContratadas.fase_2 ? 'Contratada' : 'N/A'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setFasesContratadas(prev => ({ ...prev, fase_3: !prev.fase_3 }))}
                className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer ${
                  fasesContratadas.fase_3
                    ? 'bg-emerald-50/90 border-emerald-300 text-emerald-950 shadow-2xs'
                    : 'bg-white/80 border-slate-200 text-slate-400 opacity-60 hover:opacity-80'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className={`w-4 h-4 ${fasesContratadas.fase_3 ? 'text-emerald-600' : 'text-slate-400'}`} />
                  <div>
                    <div className="text-xs font-bold">Fase 3</div>
                    <div className="text-[10px] text-slate-500 font-medium">Governança</div>
                  </div>
                </div>
                <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                  fasesContratadas.fase_3 ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-slate-200 text-slate-600 border-slate-300'
                }`}>
                  {fasesContratadas.fase_3 ? 'Contratada' : 'N/A'}
                </span>
              </button>
            </div>
          </div>

          {/* Row 4: Observação e Status (quando editando) */}
          <div className={cn("grid grid-cols-1 gap-4", editingId && "md:grid-cols-4")}>
            <div className={cn("flex flex-col gap-1.5", editingId && "md:col-span-3")}>
              <label className="text-xs font-medium text-slate-600" htmlFor="observacao">Observação (Livre)</label>
              <textarea
                id="observacao"
                rows={2}
                placeholder="Observações importantes sobre o cliente..."
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
                className="w-full p-3 rounded-xl bg-white border border-transparent text-sm text-slate-900 focus:outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 transition-all shadow-2xs resize-none"
              />
            </div>
            {editingId && (
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600" htmlFor="status_cliente">Status do Cliente</label>
                <select
                  id="status_cliente"
                  value={statusCliente}
                  onChange={(e) => setStatusCliente(e.target.value as StatusClienteEnum)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-transparent text-xs font-bold text-slate-900 focus:outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 transition-all cursor-pointer shadow-2xs"
                >
                  <option value="ativo">Ativo</option>
                  <option value="arquivado">Arquivado (Cancelado)</option>
                </select>
                <span className="text-[10px] text-slate-500">
                  Clientes arquivados ficam disponíveis no módulo Arquivados.
                </span>
              </div>
            )}
          </div>
          
          {/* Action Bar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
            <div className="flex items-center gap-2 text-xs text-indigo-900/80">
              <Lightbulb className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>
                Cada cliente cadastrado ativa automaticamente a esteira de <strong>Diagnóstico (Fase 1)</strong> no Fluxo de Trabalho.
              </span>
            </div>

            <button 
              type="submit" 
              disabled={saving}
              className="w-full sm:w-auto px-8 h-10 bg-indigo-700 text-white text-sm font-semibold rounded-xl hover:bg-indigo-800 transition-all shadow-sm flex items-center justify-center gap-2 group disabled:opacity-50 cursor-pointer shrink-0"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4 group-hover:scale-110 transition-transform" />}
              {editingId ? 'Atualizar Cliente' : 'Salvar Cliente'}
            </button>
          </div>
        </form>
      </div>

      {/* Bottom Section: Table Card (Lista de Clientes) */}
      <div className="w-full bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
        <div className="p-6 bg-slate-50/50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-indigo-600" />
            <h2 className="text-lg font-bold text-slate-900">Lista de Clientes ({processedClients.length})</h2>
          </div>
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5 w-full lg:w-auto flex-wrap">
            {/* Pílulas de Filtro por Status */}
            <div className="flex items-center gap-1 bg-slate-200/70 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setStatusFilter('todos')}
                className={cn(
                  "px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer",
                  statusFilter === 'todos' ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600 hover:text-slate-900"
                )}
              >
                Todos Status
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('ativo')}
                className={cn(
                  "px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer",
                  statusFilter === 'ativo' ? "bg-emerald-600 text-white shadow-2xs" : "text-slate-600 hover:text-emerald-700"
                )}
              >
                Ativos
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('arquivado')}
                className={cn(
                  "px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1",
                  statusFilter === 'arquivado' ? "bg-slate-700 text-white shadow-2xs" : "text-slate-600 hover:text-slate-900"
                )}
              >
                <Archive className="w-3 h-3" />
                Arquivados
              </button>
            </div>

            {/* Pílulas de Filtro por Contrato */}
            <div className="flex items-center gap-1 bg-slate-200/70 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setContratoFilter('todos')}
                className={cn(
                  "px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer",
                  contratoFilter === 'todos' ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600 hover:text-slate-900"
                )}
              >
                Todos
              </button>
              <button
                type="button"
                onClick={() => setContratoFilter('recorrente')}
                className={cn(
                  "px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1",
                  contratoFilter === 'recorrente' ? "bg-indigo-600 text-white shadow-2xs" : "text-slate-600 hover:text-indigo-700"
                )}
              >
                Recorrentes
              </button>
              <button
                type="button"
                onClick={() => setContratoFilter('poc')}
                className={cn(
                  "px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1",
                  contratoFilter === 'poc' ? "bg-amber-600 text-white shadow-2xs" : "text-slate-600 hover:text-amber-700"
                )}
              >
                POCs 🧪
              </button>
            </div>

            <div className="relative w-full sm:w-72">
              <input 
                type="text" 
                placeholder="Filtrar por nome, CNPJ, segmento ou regime..." 
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-9 pl-9 pr-4 rounded-full bg-slate-100 text-xs text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-indigo-100 focus:border-indigo-300 border border-transparent transition-all placeholder:text-slate-500" 
              />
              <Filter className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          </div>
        </div>
        
        <div className="overflow-x-auto overflow-y-auto max-h-[390px] scrollbar-thin">
          {loading ? (
            <div className="flex items-center justify-center p-16 text-slate-500 gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
              Carregando clientes...
            </div>
          ) : processedClients.length === 0 ? (
            <div className="p-16 text-center text-slate-500 text-sm">
              Nenhum cliente cadastrado no momento. Preencha o formulário acima para adicionar.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-slate-50/95 backdrop-blur-xs z-10 shadow-2xs">
                <tr className="text-slate-500 text-xs font-semibold uppercase tracking-wider border-b border-slate-200 select-none">
                  {/* Coluna Kick-off (Pré-ordenada por padrão) */}
                  <th 
                    onClick={() => handleSort('data_kickoff')}
                    className="px-6 py-3.5 whitespace-nowrap cursor-pointer hover:bg-slate-100/80 transition-colors group/th"
                  >
                    <div className="flex items-center gap-1.5 text-indigo-700 font-bold">
                      <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Data Kick-off</span>
                      {sortField === 'data_kickoff' ? (
                        sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-indigo-600" /> : <ArrowDown className="w-3.5 h-3.5 text-indigo-600" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 text-slate-400 opacity-0 group-hover/th:opacity-100 transition-opacity" />
                      )}
                    </div>
                  </th>

                  <th 
                    onClick={() => handleSort('razao_social')}
                    className="px-6 py-3.5 cursor-pointer hover:bg-slate-100/80 transition-colors group/th"
                  >
                    <div className="flex items-center gap-1.5">
                      <span>Razão Social / Grupo</span>
                      {sortField === 'razao_social' ? (
                        sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-indigo-600" /> : <ArrowDown className="w-3.5 h-3.5 text-indigo-600" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 text-slate-400 opacity-0 group-hover/th:opacity-100 transition-opacity" />
                      )}
                    </div>
                  </th>

                  <th 
                    onClick={() => handleSort('cnpj')}
                    className="px-6 py-3.5 whitespace-nowrap min-w-[170px] cursor-pointer hover:bg-slate-100/80 transition-colors group/th"
                  >
                    <div className="flex items-center gap-1.5">
                      <span>CNPJ / CNAE</span>
                      {sortField === 'cnpj' ? (
                        sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-indigo-600" /> : <ArrowDown className="w-3.5 h-3.5 text-indigo-600" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 text-slate-400 opacity-0 group-hover/th:opacity-100 transition-opacity" />
                      )}
                    </div>
                  </th>

                  <th 
                    onClick={() => handleSort('tipo_contrato')}
                    className="px-6 py-3.5 whitespace-nowrap cursor-pointer hover:bg-slate-100/80 transition-colors group/th"
                  >
                    <div className="flex items-center gap-1.5">
                      <span>Contrato / Esteira</span>
                      {sortField === 'tipo_contrato' ? (
                        sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-indigo-600" /> : <ArrowDown className="w-3.5 h-3.5 text-indigo-600" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 text-slate-400 opacity-0 group-hover/th:opacity-100 transition-opacity" />
                      )}
                    </div>
                  </th>

                  <th 
                    onClick={() => handleSort('status_cliente')}
                    className="px-6 py-3.5 whitespace-nowrap cursor-pointer hover:bg-slate-100/80 transition-colors group/th"
                  >
                    <div className="flex items-center gap-1.5">
                      <span>Status</span>
                      {sortField === 'status_cliente' ? (
                        sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-indigo-600" /> : <ArrowDown className="w-3.5 h-3.5 text-indigo-600" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 text-slate-400 opacity-0 group-hover/th:opacity-100 transition-opacity" />
                      )}
                    </div>
                  </th>

                  <th 
                    onClick={() => handleSort('regime')}
                    className="px-6 py-3.5 whitespace-nowrap cursor-pointer hover:bg-slate-100/80 transition-colors group/th"
                  >
                    <div className="flex items-center gap-1.5">
                      <span>Regime Tributário</span>
                      {sortField === 'regime' ? (
                        sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-indigo-600" /> : <ArrowDown className="w-3.5 h-3.5 text-indigo-600" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 text-slate-400 opacity-0 group-hover/th:opacity-100 transition-opacity" />
                      )}
                    </div>
                  </th>

                  <th 
                    onClick={() => handleSort('segmento')}
                    className="px-6 py-3.5 min-w-[180px] cursor-pointer hover:bg-slate-100/80 transition-colors group/th"
                  >
                    <div className="flex items-center gap-1.5">
                      <span>Segmento</span>
                      {sortField === 'segmento' ? (
                        sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-indigo-600" /> : <ArrowDown className="w-3.5 h-3.5 text-indigo-600" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 text-slate-400 opacity-0 group-hover/th:opacity-100 transition-opacity" />
                      )}
                    </div>
                  </th>

                  <th className="px-6 py-3.5">Observação</th>
                  <th className="px-6 py-3.5 text-right whitespace-nowrap">Ações</th>
                </tr>
              </thead>
              <tbody className="text-sm divide-y divide-slate-100">
                {processedClients.map((client) => {
                  const regimeKey = (client.regime || getRegimeFromSegmento(client.segmento)) as RegimeEnum;
                  const regimeConf = REGIMES_CONFIG[regimeKey] || REGIMES_CONFIG.regular;
                  const isPoc = client.tipo_contrato === 'poc';
                  const archived = isClientArchived(client);

                  // Formatar Data de Kick-off (AAAA-MM-DD -> DD/MM/AAAA)
                  const kickoffFormatted = client.data_kickoff
                    ? new Date(client.data_kickoff + 'T00:00:00').toLocaleDateString('pt-BR')
                    : null;

                  return (
                    <tr key={client.id} className={cn("hover:bg-slate-50/80 transition-colors group relative border-b border-slate-100 last:border-0", archived && "bg-slate-50/60 opacity-80")}>
                      {/* Célula Data Kick-off */}
                      <td className="px-6 py-4 whitespace-nowrap font-medium text-xs text-slate-800">
                        {kickoffFormatted ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200/80 font-bold shadow-2xs">
                            <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                            {kickoffFormatted}
                          </span>
                        ) : (
                          <span className="text-slate-400 font-normal italic text-[11px]">Não definida</span>
                        )}
                      </td>

                      <td className="px-6 py-4 relative">
                        <div className={`absolute left-0 top-0 bottom-0 w-1 ${regimeConf.barColor} rounded-r-full`}></div>
                        <div className="flex flex-col">
                          <span className="font-semibold text-slate-900">{client.razao_social}</span>
                          <span className="text-slate-500 text-[12px] mt-0.5">{client.nome_grupo || '-'}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 font-mono text-slate-600 whitespace-nowrap">
                        <div className="font-semibold text-slate-800 text-xs">{formatCNPJ(client.cnpj)}</div>
                        {client.cnae_principal && (
                          <div className="text-[11px] text-slate-400 font-normal mt-0.5">CNAE: {formatCNAE(client.cnae_principal)}</div>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {isPoc ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-300 text-[11px] font-bold gap-1 shadow-2xs">
                            <FlaskConical className="w-3 h-3 text-amber-600" />
                            POC (Em Teste)
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold gap-1 shadow-2xs">
                            <Building2 className="w-3 h-3 text-indigo-600" />
                            Recorrente
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {archived ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-200/80 text-slate-700 border border-slate-300 text-[11px] font-bold gap-1 shadow-2xs">
                            <Archive className="w-3 h-3 text-slate-600" />
                            Arquivado
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold gap-1 shadow-2xs">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                            Ativo
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={`inline-flex items-center px-3 py-1 rounded-full ${regimeConf.badgeBg} ${regimeConf.badgeText} ${regimeConf.badgeBorder} border text-[11px] font-bold gap-1.5 shadow-2xs`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${regimeConf.dotColor}`}></span>
                          {regimeConf.shortLabel}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-100 px-3 py-1.5 rounded-xl border border-slate-200/80">
                          <Tag className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate max-w-[260px]" title={client.segmento}>{client.segmento}</span>
                        </span>
                      </td>
                      <td className="px-6 py-4 max-w-[200px]">
                        <span className="text-xs text-slate-600 line-clamp-2" title={client.observacao || ''}>
                          {client.observacao || '-'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                          <button 
                            onClick={() => handleEdit(client)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                            title="Editar Cliente"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {archived ? (
                            <button
                              onClick={() => handleReactivate(client)}
                              className="p-1.5 rounded-lg text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                              title="Reativar Cliente"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                          ) : (
                            <button
                              onClick={() => setArchivingClient(client)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors cursor-pointer"
                              title="Arquivar Cliente"
                            >
                              <Archive className="w-4 h-4" />
                            </button>
                          )}
                          <button 
                            onClick={() => handleDelete(client.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            title="Excluir Permanentemente"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <ArchiveClientModal
        isOpen={Boolean(archivingClient)}
        client={archivingClient}
        onClose={() => setArchivingClient(null)}
        onConfirm={handleConfirmArchive}
      />
    </div>
  );
}

