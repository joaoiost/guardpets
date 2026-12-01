// Camada de negócio — regras do fluxo de adoção.
const repo       = require('../repositories/adocoesRepository');
const animaisRepo = require('../repositories/animaisRepository');

function gerarProtocolo() {
    return `GP-A${Date.now().toString().slice(-6)}`;
}

module.exports = {
    async solicitar({ idAnimal, idUsuario, nomeAdotante, telefone, residencia, motivacao }) {
        if (!nomeAdotante || !nomeAdotante.trim()) throw new Error('Nome é obrigatório');

        const animal = await animaisRepo.buscarPorId(idAnimal);
        if (!animal) throw new Error('Animal não encontrado');
        if (animal.status !== 'disponivel') {
            throw new Error(
                animal.status === 'adotado'
                    ? 'Este animal já foi adotado'
                    : 'Este animal já tem uma solicitação de adoção em análise'
            );
        }

        const protocolo = gerarProtocolo();

        const client = await require('../db/pool').connect();
        try {
            await client.query('BEGIN');
            const { rows } = await client.query(
                `INSERT INTO adocoes (protocolo, id_animal, id_usuario, nome_adotante, telefone, residencia, motivacao)
                 VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
                [protocolo, idAnimal, idUsuario, nomeAdotante, telefone, residencia, motivacao]
            );
            await client.query(
                `UPDATE animais SET status=$1 WHERE id=$2`,
                ['em_processo', idAnimal]
            );
            await client.query('COMMIT');
            return rows[0];
        } catch (e) {
            await client.query('ROLLBACK');
            throw e;
        } finally {
            client.release();
        }
    },

    listarPara(usuario, paginacao) {
        return usuario.tipo === 'admin'
            ? repo.listarTodas(paginacao)
            : repo.listarPorUsuario(usuario.id, paginacao);
    },

    async atualizarStatus(id, novoStatus) {
        if (!['pendente', 'aprovada', 'recusada'].includes(novoStatus)) {
            throw new Error('Status inválido');
        }
        // O trigger fn_adocao_aprovada (database.sql) cuida de refletir a
        // decisão no animal — aprovar marca "adotado", recusar volta a
        // "disponivel". Uma única fonte de verdade pras duas pontas.
        return repo.atualizarStatus(id, novoStatus);
    },
};
