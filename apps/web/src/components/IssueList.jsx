/**
 * Data problems found by the server. Errors and warnings are shown;
 * "info" notes (such as a date rollover at midnight) are shown quietly.
 */
export default function IssueList({ issues }) {
  if (!issues?.length) return null;
  const order = { error: 0, warning: 1, info: 2 };
  const sorted = [...issues].sort((a, b) => order[a.severity] - order[b.severity]);
  return (
    <ul className="issues">
      {sorted.map((issue, i) => (
        <li key={i} className={`issue ${issue.severity}`}>
          <span className="issue-tag">{issue.severity}</span> {issue.message}
        </li>
      ))}
    </ul>
  );
}
