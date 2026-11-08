// Partial pg_restore failure fixture. Drain input so its exit code reaches the caller.
process.stdin.resume();
process.stdin.on('end', () => { process.exitCode = 1; });
