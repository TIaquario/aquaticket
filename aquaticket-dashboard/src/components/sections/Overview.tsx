const card = 'rounded-xl border border-slate-200 bg-white p-5 shadow-sm';

const Overview = () => {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      <section className={card}>
        <h3 className="text-sm font-semibold text-slate-500">Receita do Dia</h3>
        <p className="mt-2 text-2xl font-bold text-slate-900">R$ 0,00</p>
      </section>
      <section className={card}>
        <h3 className="text-sm font-semibold text-slate-500">Ingressos Emitidos</h3>
        <p className="mt-2 text-2xl font-bold text-slate-900">0</p>
      </section>
      <section className={card}>
        <h3 className="text-sm font-semibold text-slate-500">Taxa de Ocupacao</h3>
        <p className="mt-2 text-2xl font-bold text-slate-900">0%</p>
      </section>
    </div>
  );
};

export default Overview;
