const baseUrl = process.env.WARMUP_URL || "http://localhost:4000";

fetch(`${baseUrl}/api/health`)
  .then(async (response) => {
    const body = await response.text();
    console.log(JSON.stringify({ status: response.status, body }));
    if (!response.ok) process.exitCode = 1;
  })
  .catch((error) => {
    console.error(JSON.stringify({ status: 0, error: error.message }));
    process.exitCode = 1;
  });
