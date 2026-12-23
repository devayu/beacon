import type { Integration } from "@beacon/db";
import { send } from "../utils/request";

type Draft = { title: string; lines: string[]; url: string; labels: string[] };
type Ticket = { externalId: string; key: string; url: string };
type State = "open" | "closed";
type Tracker = {
  create(draft: Draft): Promise<Ticket>;
  setState(id: string, state: State, note: string): Promise<void>;
  setCommitStatus?(status: { commit: string; passed: boolean; description: string; url: string }): Promise<void>;
};

type Config = Record<string, string | undefined>;

/** One small client per tracker. Each fails with the service's own reason. */
export function trackerFor(integration: Pick<Integration, "kind" | "config">, secret: string): Tracker | null {
  const config = integration.config as Config;
  const call = async (url: string, headers: Record<string, string>, method = "GET", data?: unknown) => {
    const reply = await send(url, { method, headers: { accept: "application/json", ...headers }, body: data === undefined ? undefined : JSON.stringify(data) });
    if (reply.status < 200 || reply.status >= 300)
      throw new Error(
        reply.status === 401 || reply.status === 403 ? `Access was refused (${reply.status}). Check the token and its permissions.`
          : reply.status === 404 ? "Not found. Check the project name and that the token can see it."
            : `The service replied with ${reply.status}.`,
      );
    return reply.body ? JSON.parse(reply.body) : {};
  };
  const markdown = (draft: Draft) => [...draft.lines, "", `[Open in Beacon](${draft.url})`].join("\n");

  if (integration.kind === "GITHUB") {
    const base = `${config.url || "https://api.github.com"}/repos/${config.project}`;
    const headers = { authorization: `Bearer ${secret}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" };
    return {
      async create(draft) {
        const issue = await call(`${base}/issues`, headers, "POST", { title: draft.title, body: markdown(draft), labels: draft.labels });
        return { externalId: String(issue.number), key: `#${issue.number}`, url: issue.html_url };
      },
      async setState(id, state, note) {
        await call(`${base}/issues/${id}/comments`, headers, "POST", { body: note });
        await call(`${base}/issues/${id}`, headers, "PATCH", { state });
      },
      async setCommitStatus({ commit, passed, description, url }) {
        await call(`${base}/statuses/${commit}`, headers, "POST", {
          state: passed ? "success" : "failure", description: description.slice(0, 140), target_url: url, context: "Beacon accessibility",
        });
      },
    };
  }
  if (integration.kind === "GITLAB") {
    const base = `${config.url || "https://gitlab.com"}/api/v4/projects/${encodeURIComponent(config.project ?? "")}`;
    const headers = { "private-token": secret };
    return {
      async create(draft) {
        const issue = await call(`${base}/issues`, headers, "POST", { title: draft.title, description: markdown(draft), labels: draft.labels.join(",") });
        return { externalId: String(issue.iid), key: `#${issue.iid}`, url: issue.web_url };
      },
      async setState(id, state, note) {
        await call(`${base}/issues/${id}/notes`, headers, "POST", { body: note });
        await call(`${base}/issues/${id}`, headers, "PUT", { state_event: state === "closed" ? "close" : "reopen" });
      },
      async setCommitStatus({ commit, passed, description, url }) {
        await call(`${base}/statuses/${commit}`, headers, "POST", {
          state: passed ? "success" : "failed", description: description.slice(0, 140), target_url: url, name: "Beacon accessibility",
        });
      },
    };
  }
  if (integration.kind === "JIRA") {
    const site = (config.url ?? "").replace(/\/$/, "");
    const headers = { authorization: `Basic ${Buffer.from(`${config.email}:${secret}`).toString("base64")}` };
    const doc = (lines: string[], link?: string) => ({
      type: "doc", version: 1,
      content: [
        ...lines.filter(Boolean).map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
        ...(link
          ? [{ type: "paragraph", content: [{ type: "text", text: "Open in Beacon", marks: [{ type: "link", attrs: { href: link } }] }] }]
          : []),
      ],
    });
    return {
      async create(draft) {
        const issue = await call(`${site}/rest/api/3/issue`, headers, "POST", {
          fields: {
            project: { key: config.project }, issuetype: { name: config.issueType || "Bug" }, summary: draft.title.slice(0, 250),
            description: doc(draft.lines.map(plain), draft.url), labels: draft.labels.map((label) => label.replace(/\s+/g, "-")),
          },
        });
        return { externalId: issue.id, key: issue.key, url: `${site}/browse/${issue.key}` };
      },
      async setState(id, state, note) {
        await call(`${site}/rest/api/3/issue/${id}/comment`, headers, "POST", { body: doc([note]) });
        const { transitions } = (await call(`${site}/rest/api/3/issue/${id}/transitions`, headers)) as {
          transitions: { id: string; to: { statusCategory: { key: string } } }[];
        };
        const wanted = transitions.find(({ to }) => (state === "closed" ? to.statusCategory.key === "done" : to.statusCategory.key !== "done"));
        // Workflows can forbid this step. The comment still tells the story.
        if (wanted) await call(`${site}/rest/api/3/issue/${id}/transitions`, headers, "POST", { transition: { id: wanted.id } });
      },
    };
  }
  if (integration.kind === "LINEAR") {
    const query = async (text: string, variables: Record<string, unknown>) => {
      const reply = await call(config.url || "https://api.linear.app/graphql", { authorization: secret }, "POST", { query: text, variables });
      if (reply.errors?.length) throw new Error(`Linear: ${String(reply.errors[0].message).slice(0, 200)}`);
      return reply.data;
    };
    const team = async () => {
      const data = await query(
        "query($key: String!) { teams(filter: { key: { eq: $key } }) { nodes { id states { nodes { id type position } } } } }",
        { key: config.project },
      );
      const found = data.teams.nodes[0];
      if (!found) throw new Error(`Linear has no team with the key ${config.project}.`);
      return found as { id: string; states: { nodes: { id: string; type: string; position: number }[] } };
    };
    return {
      async create(draft) {
        const { id: teamId } = await team();
        const data = await query(
          "mutation($input: IssueCreateInput!) { issueCreate(input: $input) { issue { id identifier url } } }",
          { input: { teamId, title: draft.title, description: markdown(draft) } },
        );
        const { id, identifier, url } = data.issueCreate.issue;
        return { externalId: id, key: identifier, url };
      },
      async setState(id, state, note) {
        await query("mutation($input: CommentCreateInput!) { commentCreate(input: $input) { success } }", { input: { issueId: id, body: note } });
        const { states } = await team();
        const type = state === "closed" ? "completed" : "unstarted";
        const next = states.nodes.filter((item) => item.type === type).sort((a, b) => a.position - b.position)[0];
        if (next) await query("mutation($id: String!, $input: IssueUpdateInput!) { issueUpdate(id: $id, input: $input) { success } }", { id, input: { stateId: next.id } });
      },
    };
  }
  return null;
}

const plain = (line: string) => line.replace(/^```.*$/, "").replace(/[*`]/g, "");
