const { Queue } = require('bullmq');
(async () => {
  const q = new Queue('fiscalQueue', { connection: { host: process.env.REDIS_HOST || 'localhost', port: parseInt(process.env.REDIS_PORT || '6379', 10) } });
  const jobs = await q.getJobs(['completed','waiting','active','failed'],0,10,true);
  for (const j of jobs) {
    console.log(JSON.stringify({id:j.id,name:j.name,data:j.data,finishedOn:j.finishedOn,processedOn:j.processedOn,failedReason:j.failedReason},null,2));
  }
  await q.close();
})();
