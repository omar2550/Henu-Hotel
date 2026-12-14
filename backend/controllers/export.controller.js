import { asyncHandler, audit } from "../utils/helpers/index.js";

// Maps each exportable report name to the allowed modules for role checks
const REQUIRED_MODULES = {
  journal: ["accounting"],
  "trial-balance": ["accounting"],
  income: ["accounting"],
  "balance-sheet": ["accounting"],
  money: ["accounting"],
  guests: ["pms"],
  rooms: ["pms"],
  sales: ["pos", "inventory", "accounting"],
  trips: ["trips"],
};

// Validates report type and user role permissions, then streams the generated Excel file
export const exportReport = asyncHandler(async (req, res) => {
  const { kind } = req.params;

  const required = REQUIRED_MODULES[kind];
  if (!required) throw new Error("Unknown report");

  const userModules = MODULES[req.user.role] ?? [];
  const hasAccess = required.some((m) => userModules.includes(m));
  if (!hasAccess) {
    return res
      .status(403)
      .json({ error: "Your job role cannot download this report" });
  }

  const { wb, filename } = await buildExport(kind, req.query);

  await audit(req, "Excel report downloaded", filename);

  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);

  await wb.xlsx.write(res);
  res.end();
});
