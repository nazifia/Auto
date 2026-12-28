const { test } = require("node:test");
const assert = require("node:assert");
const { execFileSync } = require("node:child_process");
const http = require("node:http");
const path = require("node:path");

const { listening, probeHost } = require("../scripts/supervise-agent");

test("supervisor probe normalises wildcard binds to a loopback address", () => {

    assert.equal(probeHost("0.0.0.0"), "127.0.0.1");
    assert.equal(probeHost("localhost"), "127.0.0.1");
    assert.equal(probeHost("::"), "::1");
    assert.equal(probeHost("127.0.0.1"), "127.0.0.1");

});

test("listening reflects whether the agent port has a live listener", async () => {

    const server = http.createServer((req, res) => res.end("ok"));

    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));

    const { port } = server.address();

    try {

        assert.equal(await listening(port, "127.0.0.1"), true);

    }
    finally {

        await new Promise(resolve => server.close(resolve));

    }

    assert.equal(await listening(port, "127.0.0.1"), false);

});

test("service FORCE_HEADLESS overrides a job's headless:false", () => {

    const script = 'const Browser = require("./src/browser");'
        + 'const b = new Browser({ headless: false });'
        + 'console.log("RESULT=" + b.options.headless);';

    const out = execFileSync(process.execPath, ["-e", script], {
        cwd: path.join(__dirname, ".."),
        env: { ...process.env, FORCE_HEADLESS: "true" },
        encoding: "utf8"
    });

    assert.match(out, /RESULT=true/);

});
