import {
  Document,
  Packer,
  Paragraph,
  Table,
  TableRow,
  TableCell,
  WidthType,
} from "docx";
export function report(rows) {
  const table = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      ["Asset", "Category", "Assigned to", "Expiry", "Status"],
      ...rows.map((a) => [
        a.asset_number,
        a.category,
        a.user_owned,
        a.expiry_date,
        a.status,
      ]),
    ].map(
      (cells) =>
        new TableRow({
          children: cells.map(
            (text) => new TableCell({ children: [new Paragraph(text)] }),
          ),
        }),
    ),
  });
  return Packer.toBlob(
    new Document({
      sections: [{ children: [new Paragraph("IT Asset Report"), table] }],
    }),
  );
}
