import client from './client';

export const getFrequenciaByTurmaData = (turmaId, data) =>
  client.get(`/api/frequencia/turma/${turmaId}/data/${data}`);

export const lancaFrequencia = (data) =>
  client.post('/api/frequencia', data);

// Justifica (ou desfaz, com justificada: false) a falta de um aluno numa chamada já lançada.
// Body: { turmaId, data: 'AAAA-MM-DD', alunoId, justificada, observacao? }
export const justificarFalta = (data) =>
  client.put('/api/frequencia/justificar', data);
