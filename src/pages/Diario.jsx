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
  Badge,
  Modal,
} from "react-bootstrap";
import { FileText, Printer } from "lucide-react";
import { getDiarioMaternal, getDiarioFundamental } from "../api/diario";
import { getTurmasByAnoLetivo, getTurmasByProfessor } from "../api/turmas";
import { carregarAnosLetivos } from "../api/anoLetivo";
import { getAlunosByTurma, getAlunoByUsuario } from "../api/alunos";
import {
  getFrequenciaByTurmaData,
  justificarFalta,
} from "../api/frequencia";
import { useAuth } from "../contexts/AuthContext";
import DiarioImpressao from "../components/DiarioImpressao";
import {
  ROLES,
  ROLES_JUSTIFICAR_FALTA,
  SEGMENTOS,
  SEGMENTO_LABELS,
} from "../utils/constants";

function fmt(valor) {
  if (valor == null) return "—";
  return Number(valor).toFixed(1);
}

function NotaCell({ valor }) {
  if (valor == null) return <span className="text-muted small">—</span>;
  const aprovado = valor >= 6;
  return (
    <span
      className={`fw-medium small ${aprovado ? "text-success" : "text-danger"}`}
    >
      {fmt(valor)}
    </span>
  );
}

function FreqBadge({ freq }) {
  const bg = freq >= 75 ? "success" : freq >= 50 ? "warning" : "danger";
  return <Badge bg={bg}>{fmt(freq)}%</Badge>;
}

// Dias de falta do mês. A falta justificada vem como false em "dias" e é
// identificada por "diasJustificados".
function faltasDoMes(mes) {
  const justificados = new Set((mes.diasJustificados ?? []).map(Number));
  return Object.entries(mes.dias ?? {})
    .filter(([, presente]) => presente === false)
    .map(([dia]) => ({ dia: Number(dia), justificada: justificados.has(Number(dia)) }))
    .sort((x, y) => x.dia - y.dia);
}

function DiaFalta({ dia, justificada, onClick }) {
  const cls = `badge ${justificada ? "text-bg-warning" : "text-bg-danger"} fw-medium`;
  const conteudo = (
    <>
      {dia} {justificada ? "J" : "F"}
    </>
  );
  if (!onClick) return <span className={cls}>{conteudo}</span>;
  return (
    <button
      type="button"
      className={`${cls} border-0`}
      onClick={onClick}
      title={justificada ? "Falta justificada — clique para editar" : "Clique para justificar"}
      style={{ cursor: "pointer" }}
    >
      {conteudo}
    </button>
  );
}

function FrequenciaSection({ frequencia, onClickFalta }) {
  if (!frequencia) return null;
  const totalJustificadas = frequencia.totalJustificadas ?? 0;
  return (
    <Card className="border-0 shadow-sm mb-3">
      <Card.Header className="bg-white border-bottom py-2 px-4 d-flex justify-content-between align-items-center">
        <small className="fw-semibold text-slate-700">Frequência</small>
        <div className="d-flex align-items-center gap-3">
          <FreqBadge freq={frequencia.frequencia} />
          <small className="text-muted">
            {frequencia.totalFaltas} falta(s)
            {totalJustificadas > 0 && ` · ${totalJustificadas} justificada(s)`}
          </small>
        </div>
      </Card.Header>
      <Card.Body className="p-3">
        {frequencia.meses.length === 0 ? (
          <p className="text-muted small mb-0">
            Nenhuma frequência registrada.
          </p>
        ) : (
          <>
            <div className="d-flex flex-wrap align-items-center gap-3 small text-muted mb-2">
              <span>P = presente</span>
              <span>
                <span className="badge text-bg-danger">F</span> = falta
              </span>
              <span>
                <span className="badge text-bg-warning">J</span> = falta
                justificada (não conta como falta)
              </span>
              {onClickFalta && <span>Clique numa falta para justificar.</span>}
            </div>
            <Row className="g-2">
              {frequencia.meses.map((mes) => {
                const faltas = faltasDoMes(mes);
                const justificadasMes = mes.totalJustificadas ?? 0;
                return (
                  <Col key={mes.mes} xs={12} sm={6} md={4}>
                    <div className="border rounded p-2 h-100">
                      <p className="fw-medium small mb-1">
                        {mes.mesNome}
                        <span className="text-muted fw-normal">
                          {" "}
                          · {mes.totalFaltas} falta(s)
                          {justificadasMes > 0 &&
                            ` · ${justificadasMes} justificada(s)`}
                        </span>
                      </p>
                      {faltas.length === 0 ? (
                        <p className="text-muted small mb-0">Sem faltas</p>
                      ) : (
                        <div className="d-flex flex-wrap gap-1">
                          {faltas.map((f) => (
                            <DiaFalta
                              key={f.dia}
                              dia={f.dia}
                              justificada={f.justificada}
                              onClick={
                                onClickFalta
                                  ? () => onClickFalta(mes.mes, f.dia, f.justificada)
                                  : undefined
                              }
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </Col>
                );
              })}
            </Row>
          </>
        )}
      </Card.Body>
    </Card>
  );
}

function NotasFundamental({ notas, resultado }) {
  if (!notas || notas.length === 0) return null;
  return (
    <Card className="border-0 shadow-sm mb-3">
      <Card.Header className="bg-white border-bottom py-2 px-4 d-flex justify-content-between align-items-center">
        <small className="fw-semibold text-slate-700">Notas</small>
        {resultado && (
          <Badge bg={resultado === "Aprovado" ? "success" : "danger"}>
            {resultado}
          </Badge>
        )}
      </Card.Header>
      <Card.Body className="p-0">
        <Table responsive className="mb-0 small">
          <thead className="table-light">
            <tr>
              <th className="ps-4">Disciplina</th>
              <th>U1</th>
              <th>U2</th>
              <th>U3</th>
              <th className="text-primary">M1°</th>
              <th>U4</th>
              <th>U5</th>
              <th>U6</th>
              <th className="text-primary">M2°</th>
              <th className="text-primary">M.Anual</th>
              <th>Rec</th>
              <th className="text-primary">M.Final</th>
              <th>Resultado</th>
            </tr>
          </thead>
          <tbody>
            {notas.map((n) => (
              <tr key={n.disciplinaId}>
                <td className="ps-4 fw-medium">{n.disciplinaNome}</td>
                <td>
                  <NotaCell valor={n.unidade1} />
                </td>
                <td>
                  <NotaCell valor={n.unidade2} />
                </td>
                <td>
                  <NotaCell valor={n.unidade3} />
                </td>
                <td>
                  <NotaCell valor={n.media1Semestre} />
                </td>
                <td>
                  <NotaCell valor={n.unidade4} />
                </td>
                <td>
                  <NotaCell valor={n.unidade5} />
                </td>
                <td>
                  <NotaCell valor={n.unidade6} />
                </td>
                <td>
                  <NotaCell valor={n.media2Semestre} />
                </td>
                <td>
                  <NotaCell valor={n.mediaAnual} />
                </td>
                <td>
                  <NotaCell valor={n.notaRecuperacao} />
                </td>
                <td>
                  <NotaCell valor={n.mediaFinal} />
                </td>
                <td>
                  {n.resultado ? (
                    <Badge
                      bg={n.resultado === "Aprovado" ? "success" : "danger"}
                      className="small"
                    >
                      {n.resultado}
                    </Badge>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card.Body>
    </Card>
  );
}

function DesenvolvimentosMaternal({ desenvolvimentos }) {
  if (!desenvolvimentos || desenvolvimentos.length === 0) return null;
  return (
    <Card className="border-0 shadow-sm mb-3">
      <Card.Header className="bg-white border-bottom py-2 px-4">
        <small className="fw-semibold text-slate-700">
          Desenvolvimento por Bimestre
        </small>
      </Card.Header>
      <Card.Body className="p-3">
        <Row className="g-3">
          {[1, 2, 3, 4].map((b) => {
            const dev = desenvolvimentos.find((d) => d.bimestre === b);
            return (
              <Col key={b} xs={12} md={6}>
                <div className="border rounded p-3">
                  <p className="fw-medium small mb-1">{b}º Bimestre</p>
                  <p
                    className="text-muted small mb-0"
                    style={{ whiteSpace: "pre-wrap" }}
                  >
                    {dev ? dev.descricao : <em>Não registrado</em>}
                  </p>
                </div>
              </Col>
            );
          })}
        </Row>
      </Card.Body>
    </Card>
  );
}

export default function Diario() {
  const { user } = useAuth();
  const isAluno = user.role === ROLES.Aluno;
  const [anosLetivos, setAnosLetivos] = useState([]);
  const [turmas, setTurmas] = useState([]);
  const [alunos, setAlunos] = useState([]);

  const [anoLetivoSelecionado, setAnoLetivoSelecionado] = useState("");
  const [turmaSelecionada, setTurmaSelecionada] = useState("");
  const [alunoSelecionado, setAlunoSelecionado] = useState("");

  const [diario, setDiario] = useState(null);
  const [segmento, setSegmento] = useState(null);

  const [loadingSelects, setLoadingSelects] = useState(true);
  const [loadingTurmas, setLoadingTurmas] = useState(false);
  const [loadingAlunos, setLoadingAlunos] = useState(false);
  const [loadingDiario, setLoadingDiario] = useState(false);
  const [erro, setErro] = useState("");
  const [recarga, setRecarga] = useState(0);

  // Justificar falta (clique num dia de falta no grid de frequência)
  const canJustify = !isAluno && ROLES_JUSTIFICAR_FALTA.includes(user.role);
  const [justificando, setJustificando] = useState(null); // { data, justificada, observacao }
  const [carregandoJust, setCarregandoJust] = useState(false);
  const [salvandoJust, setSalvandoJust] = useState(false);
  const [erroJust, setErroJust] = useState("");

  // Aluno: busca o próprio cadastro no ano informado (sem ano = ano corrente).
  // O ano é definido antes da busca para que o erro de "sem matrícula" não seja
  // limpo pelo effect do diário.
  function carregarRegistroAluno(anoId) {
    setAlunoSelecionado("");
    setTurmaSelecionada("");
    setSegmento(null);
    setDiario(null);
    setErro("");
    if (anoId) setAnoLetivoSelecionado(anoId);
    return getAlunoByUsuario(user.id, anoId || undefined)
      .then(({ data }) => {
        setAlunoSelecionado(String(data.id));
        setAnoLetivoSelecionado(String(data.anoLetivoId));
        setTurmaSelecionada(String(data.turmaId));
      })
      .catch(() =>
        setErro(
          anoId
            ? "Você não possui matrícula neste ano letivo."
            : "Não foi possível carregar o seu registro de aluno.",
        ),
      );
  }

  // Mount: anos letivos (padrão = ano corrente); Aluno resolve o próprio cadastro
  useEffect(() => {
    carregarAnosLetivos()
      .catch(() => ({ anos: [], anoCorrenteId: "" }))
      .then(({ anos, anoCorrenteId }) => {
        setAnosLetivos(anos);
        if (isAluno) return carregarRegistroAluno(anoCorrenteId);
        setAnoLetivoSelecionado(anoCorrenteId);
      })
      .finally(() => setLoadingSelects(false));
  }, []);

  // Ano letivo → turmas (not needed for Aluno — resolved at mount)
  useEffect(() => {
    if (isAluno) return;
    setTurmas([]);
    setTurmaSelecionada("");
    setAlunos([]);
    setAlunoSelecionado("");
    setDiario(null);
    setSegmento(null);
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

  // Turma → alunos (not needed for Aluno — resolved at mount)
  useEffect(() => {
    if (isAluno) return;
    setAlunos([]);
    setAlunoSelecionado("");
    setDiario(null);
    setErro("");
    if (!turmaSelecionada) return;

    const turma = turmas.find((t) => String(t.id) === String(turmaSelecionada));
    setSegmento(turma?.segmento ?? null);

    setLoadingAlunos(true);
    getAlunosByTurma(turmaSelecionada)
      .then(({ data }) => setAlunos(data))
      .catch(() => setAlunos([]))
      .finally(() => setLoadingAlunos(false));
  }, [turmaSelecionada, turmas]);

  // Aluno → diário
  useEffect(() => {
    // Para Aluno: após segmento ser definido pelo primeiro fetch, o effect re-dispara
    // mas não deve re-buscar — o diário já está carregado.
    if (isAluno && segmento !== null) return;
    setDiario(null);
    setErro("");
    if (!alunoSelecionado || !anoLetivoSelecionado) return;

    setLoadingDiario(true);

    if (isAluno) {
      // segmento desconhecido — tenta Maternal, cai em Fundamental
      getDiarioMaternal(alunoSelecionado, anoLetivoSelecionado)
        .then(({ data }) => {
          setSegmento(SEGMENTOS.Maternal);
          setDiario(data);
          setLoadingDiario(false);
        })
        .catch(() =>
          getDiarioFundamental(alunoSelecionado, anoLetivoSelecionado)
            .then(({ data }) => {
              setSegmento(SEGMENTOS.Fundamental);
              setDiario(data);
            })
            .catch(() => setErro("Não foi possível carregar o diário."))
            .finally(() => setLoadingDiario(false)),
        );
      return;
    }

    if (segmento == null) {
      setLoadingDiario(false);
      return;
    }
    const loadFn =
      segmento === SEGMENTOS.Maternal
        ? getDiarioMaternal
        : getDiarioFundamental;
    loadFn(alunoSelecionado, anoLetivoSelecionado)
      .then(({ data }) => setDiario(data))
      .catch(() => setErro("Não foi possível carregar o diário."))
      .finally(() => setLoadingDiario(false));
  }, [alunoSelecionado, anoLetivoSelecionado, segmento, recarga]);

  async function abrirJustificativa(mes, dia, justificada) {
    const pad = (n) => String(n).padStart(2, "0");
    const dataFalta = `${diario.anoLetivo}-${pad(mes)}-${pad(dia)}`;
    setErroJust("");
    setJustificando({ data: dataFalta, justificada: true, jaJustificada: justificada, observacao: "" });
    // Busca a observação já registrada na chamada daquele dia
    setCarregandoJust(true);
    try {
      const { data: freq } = await getFrequenciaByTurmaData(turmaSelecionada, dataFalta);
      const registro = freq.alunos?.find((a) => String(a.alunoId) === String(alunoSelecionado));
      if (registro) {
        setJustificando((j) =>
          j && j.data === dataFalta
            ? { ...j, observacao: registro.observacao ?? "" }
            : j,
        );
      }
    } catch {
      /* sem observação para pré-preencher */
    } finally {
      setCarregandoJust(false);
    }
  }

  async function salvarJustificativa(e) {
    e.preventDefault();
    setSalvandoJust(true);
    setErroJust("");
    try {
      await justificarFalta({
        turmaId: Number(turmaSelecionada),
        data: justificando.data,
        alunoId: Number(alunoSelecionado),
        justificada: justificando.justificada,
        observacao: justificando.observacao || null,
      });
      setJustificando(null);
      setRecarga((r) => r + 1);
    } catch (err) {
      setErroJust(err.response?.data?.message || "Erro ao salvar a justificativa.");
    } finally {
      setSalvandoJust(false);
    }
  }

  if (loadingSelects) {
    return (
      <div className="text-center p-5">
        <Spinner variant="primary" />
      </div>
    );
  }

  return (
    <div>
      <div className="d-flex align-items-center justify-content-between mb-4">
        <div className="d-flex align-items-center gap-2">
          <FileText size={20} className="text-slate-600" />
          <h5 className="fw-bold text-slate-800 mb-0">Diário</h5>
        </div>
        {diario && (
          <Button
            size="md"
            className="d-flex align-items-center justify-content-between mb-4"
            variant="outline-success"
            onClick={() => window.print()}
          >
            <Printer size={14} className="me-1" />
            Exportar PDF
          </Button>
        )}
      </div>

      {isAluno && anosLetivos.length > 1 && (
        <Card className="border-0 shadow-sm mb-3">
          <Card.Body className="py-3 px-4">
            <Form.Group style={{ maxWidth: 200 }}>
              <Form.Label className="small fw-medium">Ano Letivo</Form.Label>
              <Form.Select
                value={anoLetivoSelecionado}
                onChange={(e) => carregarRegistroAluno(e.target.value)}
              >
                {anosLetivos.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.ano}
                  </option>
                ))}
              </Form.Select>
            </Form.Group>
          </Card.Body>
        </Card>
      )}

      {!isAluno && (
        <Card className="border-0 shadow-sm mb-3">
          <Card.Body className="py-3 px-4">
            <Row className="g-3 align-items-end">
              <Col xs={12} md={3}>
                <Form.Group>
                  <Form.Label className="small fw-medium">
                    Ano Letivo
                  </Form.Label>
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
                          {t.nome} — {SEGMENTO_LABELS[t.segmento]}
                        </option>
                      ))}
                    </Form.Select>
                  )}
                </Form.Group>
              </Col>
              <Col xs={12} md={4}>
                <Form.Group>
                  <Form.Label className="small fw-medium">Aluno</Form.Label>
                  {loadingAlunos ? (
                    <div className="d-flex align-items-center gap-2 pt-1">
                      <Spinner size="sm" variant="secondary" />
                      <small className="text-muted">Carregando...</small>
                    </div>
                  ) : (
                    <Form.Select
                      value={alunoSelecionado}
                      onChange={(e) => setAlunoSelecionado(e.target.value)}
                      disabled={!turmaSelecionada || alunos.length === 0}
                    >
                      <option value="">Selecione o aluno</option>
                      {alunos.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.numeroChamada}. {a.nome}
                        </option>
                      ))}
                    </Form.Select>
                  )}
                </Form.Group>
              </Col>
            </Row>
          </Card.Body>
        </Card>
      )}

      {erro ? (
        <Alert variant="danger" className="py-2 small">
          {erro}
        </Alert>
      ) : !alunoSelecionado ? (
        <Card className="border-0 shadow-sm">
          <Card.Body className="text-center p-5 text-muted small">
            Selecione ano letivo, turma e aluno para visualizar o diário.
          </Card.Body>
        </Card>
      ) : loadingDiario ? (
        <div className="text-center p-5">
          <Spinner variant="primary" />
        </div>
      ) : diario ? (
        <div id="diario-content">
          <DiarioImpressao diario={diario} segmento={segmento} />
          <Card className="border-0 shadow-sm mb-3">
            <Card.Body className="py-3 px-4">
              <Row className="g-2">
                <Col xs={12} md={6}>
                  <p className="fw-bold fs-6 mb-1">{diario.alunoNome}</p>
                  <p className="text-muted small mb-0">
                    Nº {diario.numeroChamada} · {diario.turmaNome} ·{" "}
                    {diario.anoLetivo}
                  </p>
                </Col>
                <Col
                  xs={12}
                  md={6}
                  className="d-flex align-items-center justify-content-md-end gap-2"
                >
                  <Badge
                    bg={segmento === SEGMENTOS.Maternal ? "warning" : "primary"}
                  >
                    {SEGMENTO_LABELS[segmento]}
                  </Badge>
                  {diario.resultado && (
                    <Badge
                      bg={
                        diario.resultado === "Aprovado" ? "success" : "danger"
                      }
                    >
                      {diario.resultado}
                    </Badge>
                  )}
                </Col>
              </Row>
            </Card.Body>
          </Card>

          <FrequenciaSection
            frequencia={diario.frequencia}
            onClickFalta={
              canJustify && turmaSelecionada ? abrirJustificativa : undefined
            }
          />

          {segmento === SEGMENTOS.Fundamental && (
            <NotasFundamental
              notas={diario.notas}
              resultado={diario.resultado}
            />
          )}

          {segmento === SEGMENTOS.Maternal && (
            <DesenvolvimentosMaternal
              desenvolvimentos={diario.desenvolvimentos}
            />
          )}
        </div>
      ) : null}

      <Modal show={!!justificando} onHide={() => setJustificando(null)} centered>
        <Form onSubmit={salvarJustificativa}>
          <Modal.Header closeButton>
            <Modal.Title className="fs-6 fw-bold">Justificar falta</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            {erroJust && (
              <Alert variant="danger" className="py-2 small">
                {erroJust}
              </Alert>
            )}
            {justificando && (
              <>
                <p className="small mb-3">
                  <strong>{diario?.alunoNome}</strong> ·{" "}
                  {justificando.data.split("-").reverse().join("/")}
                </p>
                {carregandoJust ? (
                  <div className="d-flex align-items-center gap-2 small text-muted">
                    <Spinner size="sm" variant="secondary" /> Carregando...
                  </div>
                ) : (
                  <>
                    <Form.Check
                      type="checkbox"
                      id="justificar-falta"
                      className="mb-3"
                      label="Falta justificada"
                      checked={justificando.justificada}
                      onChange={(e) =>
                        setJustificando((j) => ({ ...j, justificada: e.target.checked }))
                      }
                    />
                    <Form.Group>
                      <Form.Label className="small fw-medium">Observação</Form.Label>
                      <Form.Control
                        value={justificando.observacao}
                        onChange={(e) =>
                          setJustificando((j) => ({ ...j, observacao: e.target.value }))
                        }
                        placeholder="Ex: Atestado médico"
                      />
                    </Form.Group>
                    {justificando.jaJustificada && !justificando.justificada && (
                      <Form.Text className="text-danger">
                        Ao salvar, a justificativa será desfeita e a falta voltará a contar.
                      </Form.Text>
                    )}
                  </>
                )}
              </>
            )}
          </Modal.Body>
          <Modal.Footer>
            <Button variant="secondary" size="sm" onClick={() => setJustificando(null)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={salvandoJust || carregandoJust}
            >
              {salvandoJust && <Spinner size="sm" className="me-1" />}
              Salvar
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>
    </div>
  );
}
