"""Black-box tests only. No BB access, release checkout or long-lived instance."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
CLI = Path(os.environ["GOAL_EXECUTOR"]).resolve(strict=True)
PIN = "4171158c311116dc46dbdf918c8a30b76abd298af02c78d0299b2988197da14a"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def write(path, obj):
    path.write_text(json.dumps(obj), encoding="utf-8")


class Goal(unittest.TestCase):
    def setUp(self):
        self.assertEqual(digest(CLI.read_bytes()), PIN)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        for source in HERE.parent.glob("*.alula.md"):
            shutil.copyfile(source, self.root / source.name)
        self.assertEqual(len(list(self.root.glob("*.alula.md"))), 8)
        (self.root / "empty").touch()
        write(self.root / "input", {})
        self.leaves = (HERE / "leaves.toml").read_text()
        self.env = {"PATH": "/usr/bin:/bin", "HOME": str(self.root),
                    "GIT_CONFIG_NOSYSTEM": "1", "LC_ALL": "C"}

    def command(self, *args, rc=3):
        p = subprocess.run(args, cwd=self.root, env=self.env, capture_output=True,
                           timeout=60, text=True)
        self.assertEqual(p.returncode, rc, (args, p.stdout, p.stderr))
        return p.stdout

    def folder(self, key):
        return self.root / ".alula" / key

    def snapshot(self, key):
        return digest((self.folder(key) / "inst.snapshot").read_bytes())

    def records(self, key):
        return {p.name: p.read_bytes() for p in self.folder(key).iterdir()
                if p.suffix in {".snapshot", ".events", ".journal"}}

    def prepare(self, key, policy=None):
        config = self.leaves
        if policy:
            config += "\nreview = " + json.dumps(policy) + "\n"
        (self.root / "config").write_text(config)
        self.command(CLI, "prepare", "alula-js-goal.alula.md", "--id", key,
                     "--registry", "empty", "--config", "config", "--input", "input", rc=0)
        self.assertIn("pending Audit", self.command(CLI, "resume", key))

    def feed(self, key, name, data, *extra, rc=3):
        write(self.root / "signal", data)
        return self.command(CLI, "resume", key, "--signal", name, "signal",
                            "--snapshot", self.snapshot(key), *extra, rc=rc)

    def test_queue(self):
        ids = ["missing", "foreign", "torn", "ready", "audit"]
        saved = {}
        for key in ids:
            self.prepare(key)
            if key == "audit":
                continue
            plan = dict(pin="0261e48", scope="restart", baseline="base")
            self.assertIn("child ready canonaudit-1",
                          self.feed(key, "plan", plan, "--yield-child"))
            folder = self.folder(key)
            child = folder / "child-canonaudit-1.snapshot"
            saved[key] = child.read_bytes()
            if key == "ready":
                continue
            journal = folder / "inst.journal"
            before, mark, _ = journal.read_bytes().partition(b"done canonaudit-1 ")
            self.assertTrue(mark)
            self.assertEqual(before.count(b"admit canonaudit-1\n"), 1)
            journal.write_bytes(before)
            if key == "missing":
                child.unlink()
            elif key == "torn":
                child.write_bytes(saved[key][:-1])
            else:
                self.assertNotEqual(saved[key], saved["missing"])
                child.write_bytes(saved["missing"])

        manifest = self.root / "manifest"
        write(manifest, dict(version=1, items=[
            dict(id=k, action="run", artifact=(self.folder(k) / "artifact").read_text())
            for k in ids]))
        pin = digest(manifest.read_bytes())
        cmd = (CLI, "queue", "manifest", "--sha256")
        original = {k: self.records(k) for k in ids}
        self.command(*cmd, "0" * 64, rc=2)
        self.assertEqual(original, {k: self.records(k) for k in ids})
        for repaired, count in [(False, 4), (True, 2)]:
            if repaired:
                for k in ids[:3]:
                    (self.folder(k) / "child-canonaudit-1.snapshot").write_bytes(saved[k])
            for turn in range(count):
                report = json.loads(self.command(*cmd, pin))
                self.assertEqual(report["sha256"], pin)
                self.assertEqual([x["id"] for x in report["items"]], ids)
                for row in report["items"]:
                    key = row["id"]
                    pending = key == "audit" or key == "ready" or repaired
                    state = "Audit" if key == "audit" else "Implement"
                    expected = ((state, "", "pending") if pending else
                                ("CallCanonAudit", "canonaudit-1", "unknown"))
                    # Three unresolved calls occupy the entire pool.
                    if key == "ready" and not repaired:
                        expected = ("", "", "capacity")
                    self.assertEqual(row["status"], "stopped")
                    self.assertEqual((row["state"], row["request"], row["reason"]), expected)
                    if turn or key == "audit" or not repaired:
                        self.assertEqual(self.records(key), original[key])
                    original[key] = self.records(key)
        for key in ids[:-1]:
            journal = (self.folder(key) / "inst.journal").read_text().splitlines()
            self.assertEqual([x for x in journal if x.startswith("admit ")],
                             ["admit canonaudit-1", "admit planning-1"])
            if key != "ready":
                self.assertEqual(sum(x.startswith("resolved canonaudit-1 ") for x in journal), 1)

    def idle(self, key, state):
        before = self.records(key)
        artifact = (self.folder(key) / "artifact").read_text()
        plan = self.root / "idle"
        write(plan, dict(version=1, items=[dict(id=key, action="run", artifact=artifact)]))
        report = json.loads(self.command(CLI, "queue", "idle", "--sha256",
                                         digest(plan.read_bytes())))
        self.assertEqual(report["items"], [dict(id=key, artifact=artifact, state=state,
                                                status="stopped", request="", reason="pending")])
        self.assertEqual(self.records(key), before)

    def test_decisions(self):
        repo = self.root / "release"
        repo.mkdir()
        git = Path("/usr/bin/git")
        template = json.loads((HERE / "review.template.json").read_text())
        branch = template["merge"]["branch"]

        def g(*args):
            return self.command(git, "-C", repo, *args, rc=0).strip()

        def commit(name):
            (repo / "data").write_text(name)
            g("add", "data")
            g("-c", "user.name=Test", "-c", "user.email=test@example.invalid",
              "commit", "-qm", name)
            return g("rev-parse", "HEAD")

        g("init", "-q", "--initial-branch", branch)
        base = commit("base")
        g("switch", "-qc", "candidate")
        sha = commit("candidate")
        g("switch", "-q", branch)
        reports = [self.root / name for name in template["reports"]]
        self.assertEqual(len(set(reports)), 23)
        for path in reports:
            self.assertEqual(path.parent, self.root)
            path.write_text(path.name)
        evidence = digest("".join(digest(p.read_bytes()) for p in reports).encode())
        inbox = self.root / "events"
        inbox.mkdir(mode=0o700)
        template.update(owner="owner", reviewer="reviewer", after=20, source=str(inbox),
                        reports=list(map(str, reports)))
        template["merge"].update(root=str(repo), git_sha256=digest(git.read_bytes()))

        for key, verdict in [("retry", "REJECT"), ("accept", "ACCEPT")]:
            folder = self.folder(key)
            self.prepare(key, dict(template, instance=str(folder)))
            self.idle(key, "Audit")
            self.assertIn("pending Implement", self.feed(key, "plan", dict(
                pin="0261e48", scope="fixture", baseline=base)))
            self.idle(key, "Implement")
            self.assertIn("pending Verify", self.feed(key, "build", dict(sha=sha, reviewed=True)))
            self.idle(key, "Verify")
            checks = dict(sha=sha, native=True, package_ok=True, browsers=True, ui=True,
                          mutations=True, recovery=True, performance=True, report=evidence)
            self.assertIn("pending Verify", self.feed(key, "checks", dict(checks, sha=base)))
            self.assertIn("pending IndependentReview", self.feed(key, "checks", checks))
            pin = self.snapshot(key)

            def refuse(*args):
                before = self.records(key)
                self.command(CLI, "resume", key, *args, rc=1)
                self.assertEqual(before, self.records(key))

            def event(seq, sender="reviewer", token=pin):
                path = inbox / (str(seq) + ".json")
                text = f"ALULA_{verdict} {sha} {evidence} {token}"
                write(path, dict(seq=seq, threadId="owner", type="client/turn/requested",
                                 data=dict(source="tell", senderThreadId=sender,
                                           input=[dict(type="text", text=text)])))
                path.chmod(0o400)

            write(self.root / "fake", dict(sha=sha, approved=True, full_canon=False, benchmark=False))
            refuse("--signal", "review", "fake", "--snapshot", pin)
            seq = 21 if key == "retry" else 31
            event(seq, sender="owner")
            refuse("--decision", str(seq), "--snapshot", pin)
            event(seq + 1, token="0" * 64)
            refuse("--decision", str(seq + 1), "--snapshot", pin)
            event(seq + 2)
            self.idle(key, "IndependentReview")
            decision = ("--decision", str(seq + 2), "--snapshot", pin)
            report = reports[-1]
            report.write_text("changed")
            refuse(*decision)
            report.write_text(report.name)
            output = self.command(CLI, "resume", key, *decision)
            refuse(*decision)
            if verdict == "REJECT":
                self.assertIn("pending Implement", output)
                continue
            self.assertIn("pending Merge", output)
            self.idle(key, "Merge")
            merge_pin = self.snapshot(key)
            confirm = ("--confirm-merge", "--snapshot", merge_pin)
            write(self.root / "fake", dict(sha=sha, clean=True))
            refuse("--signal", "merged", "fake", "--snapshot", merge_pin)
            refuse(*confirm)
            self.assertEqual(g("rev-parse", "HEAD"), base)
            g("switch", "-q", "candidate")
            refuse(*confirm)
            g("switch", "-q", branch)
            g("merge", "--ff-only", "candidate")
            log = g("reflog", "--format=%H")
            (repo / "dirty").touch()
            refuse(*confirm)
            (repo / "dirty").unlink()
            report.write_text("changed")
            refuse(*confirm)
            report.write_text(report.name)
            self.assertIn("pending Cleanup", self.command(CLI, "resume", key, *confirm))
            self.idle(key, "Cleanup")
            receipt = folder / ("merge-" + merge_pin + ".json")
            self.assertEqual(json.loads(receipt.read_text())["head"], sha)
            refuse(*confirm)
            final = self.feed(key, "closed", {}, rc=0)
            self.assertIn("finished Continue", final)
            self.assertIn("NextBatch", final)
            self.assertEqual(self.command(CLI, "resume", key, rc=0), final)
            self.assertEqual(g("reflog", "--format=%H"), log)
            self.assertEqual(g("status", "--porcelain"), "")
            journal = (folder / "inst.journal").read_text().splitlines()
            # Two distinct verification calls, one on stale evidence.
            calls = [x for x in journal if x.startswith("admit ")]
            self.assertEqual(len(calls), 8)
            self.assertEqual(len(set(calls)), 8)


if __name__ == "__main__":
    unittest.main()
