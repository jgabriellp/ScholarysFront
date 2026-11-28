import { useState, useEffect } from "react";
import {
  Card,
  Table,
  Button,
  Form,
  Row,
  Col,
  Spinner,
  Alert,
} from "react-bootstrap";
import { ClipboardList } from "lucide-react";
import {
  getFrequenciaByTurmaData,
  lancaFrequencia,
  justificarFalta,
} from "../api/frequencia";
import { getTurmasByAnoLetivo, getTurmasByProfessor } from "../api/turmas";
import { carregarAnosLetivos } from "../api/anoLetivo";
import { getAlunosByTurma } from "../api/alunos";
import { useAuth } from "../contexts/AuthContext";
import { ROLES, ROLES_JUSTIFICAR_FALTA } from "../utils/constants";

export default function Frequencia() {
  const { user } = useAuth();
  const canSave = user.role === ROLES.Admin || user.role === ROLES.Professor;
  // Diretor/Coordenador não lançam chamada, mas podem justificar faltas já lançadas
  const canJustify = ROLES_JUSTIFICAR_FALTA.includes(user.role);
  const today = new Date().toISOString().split("T")[0];

  const [anosLetivos, setAnosLetivos] = useState([]);
  const [turmas, setTurmas] = useState([]);
  const [alunos, setAlunos] = useState([]);
  const [presencas, setPresencas] = useState({});
  const [observacoes, setObservacoes] = useState({});
  const [justificadas, setJustificadas] = useState({});
  const [chamadaLancada, setChamadaLancada] = useState(false);
  const [salvandoJustificativa, setSalvandoJustificativa] = useState(null);

  const [anoLetivoSelecionado, setAnoLetivoSelecionado] = useState("");
  const [turmaSelecionada, setTurmaSelecionada] = useState("");
  const [data, setData] = useState(today);

  const [loadingSelects, setLoadingSelects] = useState(true);
  const [loadingTurmas, setLoadingTurmas] = useState(false);
  const [loadingAlunos, setLoadingAlunos] = useState(false);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  // Mount: carrega anos letivos e seleciona o ano corrente
  useEffect(() => {
    carregarAnosLetivos()
      .then(({ anos, anoCorrenteId }) => {
        setAnosLetivos(anos);
        setAnoLetivoSelecionado(anoCorrenteId);
      })
      .finally(() => setLoadingSelects(false));
  }, []);

  // Ano letivo → turmas
  useEffect(() => {
    setTurmas([]);
    setTurmaSelecionada("");
    setAlunos([]);
    setPresencas({});
    setObservacoes({});
    setJustificadas({});
    setChamadaLancada(false);
    if (!anoLetivoSelecionado) return;

    setLoadingTurmas(true);
    const fetch =
      user.role === ROLES.Professor
        ? getTurmasByProfessor(user.id, anoLetivoSelecionado)
        : getTurmasByAnoLetivo(anoLetivoSelecionado);
    fetch
      .then(({ data }) =>
        setTurmas(Array.isArray(data) ? data : (data.data ?? [])),
      )
      .catch(() => setTurmas([]))
      .finally(() => setLoadingTurmas(false));
  }, [anoLetivoSelecionado]);

  // Turma + data → alunos e frequência existente
  useEffect(() => {
    if (!turmaSelecionada) {
      setAlunos([]);
      setPresencas({});
      setObservacoes({});
      setJustificadas({});
      setChamadaLancada(false);
      return;
    }

    let cancelled = false;
    setLoadingAlunos(true);
    setSuccess("");

    async function load() {
      try {
        const { data: alunosData } = await getAlunosByTurma(turmaSelecionada);
        if (cancelled) return;

        setAlunos(alunosData);
        const defaults = Object.fromEntries(
          alunosData.map((a) => [a.id, true]),
        );

        const obsDefaults = {};
        const justDefaults = {};
        let lancada = false;
        try {
          const { data: freq } = await getFrequenciaByTurmaData(
            turmaSelecionada,
            data,
          );
          if (cancelled) return;
          freq.alunos.forEach((a) => {
            defaults[a.alunoId] = a.presente;
            if (a.observacao) obsDefaults[a.alunoId] = a.observacao;
            if (a.justificada) justDefaults[a.alunoId] = true;
          });
          lancada = true;
        } catch {
          /* sem registro para esta data — mantém todos presentes */
        }

        setPresencas(defaults);
        setObservacoes(obsDefaults);
        setJustificadas(justDefaults);
        setChamadaLancada(lancada);
      } finally {
        if (!cancelled) setLoadingAlunos(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [turmaSelecionada, data]);

  function togglePresenca(alunoId) {
    const ficaPresente = !(presencas[alunoId] ?? true);
    setPresencas((prev) => ({ ...prev, [alunoId]: ficaPresente }));
    // Presença remove a justificativa (o backend faz o mesmo)
    if (ficaPresente) setJustificadas((prev) => ({ ...prev, [alunoId]: false }));
  }

  function marcarTodos(presente) {
    setPresencas(Object.fromEntries(alunos.map((a) => [a.id, presente])));
    if (presente) setJustificadas({});
  }

  // Diretor/Coordenador: justifica uma falta por vez numa chamada já lançada
  async function salvarJustificativa(alunoId) {
    setSalvandoJustificativa(alunoId);
    setError("");
    setSuccess("");
    try {
      await justificarFalta({
        turmaId: Number(turmaSelecionada),
        data,
        alunoId,
        justificada: !!justificadas[alunoId],
        observacao: observacoes[alunoId] || null,
      });
      setSuccess("Justificativa salva com sucesso!");
    } catch (err) {
      setError(err.response?.data?.message || "Erro ao salvar a justificativa.");
    } finally {
      setSalvandoJustificativa(null);
    }
  }

  async function handleSave() {
    if (
      !turmaSelecionada ||
      !anoLetivoSelecionado ||
      !data ||
      alunos.length === 0
    )
      return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      await lancaFrequencia({
        turmaId: Number(turmaSelecionada),
        anoLetivoId: Number(anoLetivoSelecionado),
        data,
        // Reenvia sempre a justificativa e a observação atuais (vindas do GET ou
        // editadas aqui): a observação omitida seria apagada pelo backend.
        alunos: alunos.map((a) => {
          const presente = presencas[a.id] ?? true;
          return {
            alunoId: a.id,
            presente,
            justificada: !presente && !!justificadas[a.id],
            ...(observacoes[a.id] ? { observacao: observacoes[a.id] } : {}),
          };
        }),
      });
      setChamadaLancada(true);
      setSuccess("Frequência registrada com sucesso!");
    } catch (err) {
      setError(err.response?.data?.message || "Erro ao registrar frequência.");
    } finally {
      setSaving(false);
    }
  }

  const totalPresentes = alunos.filter((a) => presencas[a.id] ?? true).length;
  const totalJustificadas = alunos.filter(
    (a) => !(presencas[a.id] ?? true) && justificadas[a.id],
  ).length;
  const totalFaltas = alunos.length - totalPresentes - totalJustificadas;
  // Quem pode mexer na justificativa nesta tela
  const podeEditarJustificativa = canSave || (canJustify && chamadaLancada);
  const justificaPorLinha = !canSave && canJustify && chamadaLancada;

  if (loadingSelects) {
    return (
      <div className="text-center p-5">
        <Spinner variant="primary" />
      </div>
    );
  }

  return (
    <div>
      <div className="d-flex align-items-center gap-2 mb-4">
        <ClipboardList size={20} className="text-slate-600" />
        <h5 className="fw-bold text-slate-800 mb-0">Frequência</h5>
      </div>

      <Card className="border-0 shadow-sm mb-3">
        <Card.Body className="py-3 px-4">
          <Row className="g-3 align-items-end">
            <Col xs={12} md={3}>
              <Form.Group>
                <Form.Label className="small fw-medium">Ano Letivo</Form.Label>
                <Form.Select
                  value={anoLetivoSelecionado}
                  onChange={(e) => setAnoLetivoSelecionado(e.target.value)}
                >
                  <option value="">Selecione</option>
                  {anosLetivos.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.ano}
                    </option>
                  ))}
                </Form.Select>
              </Form.Group>
            </Col>
            <Col xs={12} md={4}>
              <Form.Group>
                <Form.Label className="small fw-medium">Turma</Form.Label>
                {loadingTurmas ? (
                  <div className="d-flex align-items-center gap-2 pt-1">
                    <Spinner size="sm" variant="secondary" />
                    <small className="text-muted">Carregando...</small>
                  </div>
                ) : (
                  <Form.Select
                    value={turmaSelecionada}
                    onChange={(e) => setTurmaSelecionada(e.target.value)}
                    disabled={!anoLetivoSelecionado || turmas.length === 0}
                  >
                    <option value="">Selecione a turma</option>
                    {turmas.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nome}
                      </option>
                    ))}
                  </Form.Select>
                )}
              </Form.Group>
            </Col>
            <Col xs={12} md={3}>
              <Form.Group>
                <Form.Label className="small fw-medium">Data</Form.Label>
                <Form.Control
                  type="date"
                  value={data}
                  onChange={(e) => setData(e.target.value)}
                />
              </Form.Group>
            </Col>
          </Row>
        </Card.Body>
      </Card>

      {!turmaSelecionada ? (
        <Card className="border-0 shadow-sm">
          <Card.Body className="text-center p-5 text-muted small">
            Selecione o ano letivo e a turma para registrar a frequência.
          </Card.Body>
        </Card>
      ) : loadingAlunos ? (
        <div className="text-center p-5">
          <Spinner variant="primary" />
        </div>
      ) : alunos.length === 0 ? (
        <Card className="border-0 shadow-sm">
          <Card.Body className="text-center p-5 text-muted small">
            Nenhum aluno cadastrado nesta turma.
          </Card.Body>
        </Card>
      ) : (
        <>
          {success && (
            <Alert
              variant="success"
              className="py-2 small mb-3"
              dismissible
              onClose={() => setSuccess("")}
            >
              {success}
            </Alert>
          )}
          {error && (
            <Alert
              variant="danger"
              className="py-2 small mb-3"
              dismissible
              onClose={() => setError("")}
            >
              {error}
            </Alert>
          )}

          <Card className="border-0 shadow-sm">
            <Card.Header className="bg-white border-bottom py-3 px-4">
              <div className="d-flex justify-content-between align-items-center">
                <div className="d-flex gap-3 small">
                  <span className="text-muted">
                    Total:{" "}
                    <strong className="text-dark">{alunos.length}</strong>
                  </span>
                  <span className="text-success">
                    Presentes: <strong>{totalPresentes}</strong>
                  </span>
                  <span className="text-danger">
                    Faltas: <strong>{totalFaltas}</strong>
                  </span>
                  <span className="text-warning-emphasis">
                    Justificadas: <strong>{totalJustificadas}</strong>
                  </span>
                </div>
                {canSave && (
                  <div className="d-flex gap-2">
                    <Button
                      size="sm"
                      variant="outline-secondary"
                      onClick={() => marcarTodos(true)}
                    >
                      Todos presentes
                    </Button>
                    <Button
                      size="sm"
                      variant="outline-secondary"
                      onClick={() => marcarTodos(false)}
                    >
                      Todos faltaram
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={handleSave}
                      disabled={saving}
                    >
                      {saving && <Spinner size="sm" className="me-1" />}
                      Salvar
                    </Button>
                  </div>
                )}
              </div>
            </Card.Header>
            <Card.Body className="p-0">
              <Table hover responsive className="mb-0">
                <thead className="table-light">
                  <tr>
                    <th className="ps-4" style={{ width: 60 }}>
                      Nº
                    </th>
                    <th>Nome</th>
                    <th style={{ width: 160 }}>Presença</th>
                    <th>Justificativa de falta</th>
                  </tr>
                </thead>
                <tbody>
                  {alunos.map((aluno) => {
                    const presente = presencas[aluno.id] ?? true;
                    const obs = observacoes[aluno.id] ?? "";
                    const justificada = !presente && !!justificadas[aluno.id];
                    return (
                      <tr
                        key={aluno.id}
                        className={
                          presente
                            ? ""
                            : justificada
                              ? "table-warning"
                              : "table-danger"
                        }
                      >
                        <td className="ps-4 text-muted">
                          {aluno.numeroChamada}
                        </td>
                        <td className="fw-medium">{aluno.nome}</td>
                        <td>
                          <Form.Check
                            type="switch"
                            id={`switch-${aluno.id}`}
                            checked={presente}
                            onChange={() => canSave && togglePresenca(aluno.id)}
                            disabled={!canSave}
                            label={
                              presente ? (
                                <span className="text-success small fw-medium">
                                  Presente
                                </span>
                              ) : justificada ? (
                                <span className="text-warning-emphasis small fw-medium">
                                  Falta justificada
                                </span>
                              ) : (
                                <span className="text-danger small fw-medium">
                                  Falta
                                </span>
                              )
                            }
                          />
                        </td>
                        <td>
                          {!presente ? (
                            <div className="d-flex flex-wrap align-items-center gap-2">
                              <Form.Check
                                type="checkbox"
                                id={`justificada-${aluno.id}`}
                                label={<span className="small">Falta justificada</span>}
                                checked={justificada}
                                disabled={!podeEditarJustificativa}
                                onChange={(e) =>
                                  setJustificadas((prev) => ({
                                    ...prev,
                                    [aluno.id]: e.target.checked,
                                  }))
                                }
                              />
                              <Form.Control
                                size="sm"
                                type="text"
                                placeholder="Ex: Atestado médico"
                                value={obs}
                                onChange={(e) =>
                                  podeEditarJustificativa &&
                                  setObservacoes((prev) => ({
                                    ...prev,
                                    [aluno.id]: e.target.value,
                                  }))
                                }
                                readOnly={!podeEditarJustificativa}
                                style={{ maxWidth: 280 }}
                              />
                              {justificaPorLinha && (
                                <Button
                                  size="sm"
                                  variant="outline-primary"
                                  onClick={() => salvarJustificativa(aluno.id)}
                                  disabled={salvandoJustificativa === aluno.id}
                                >
                                  {salvandoJustificativa === aluno.id && (
                                    <Spinner size="sm" className="me-1" />
                                  )}
                                  Salvar
                                </Button>
                              )}
                            </div>
                          ) : obs ? (
                            <small className="text-muted fst-italic">
                              {obs}
                            </small>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </Card.Body>
          </Card>
        </>
      )}
    </div>
  );
}
