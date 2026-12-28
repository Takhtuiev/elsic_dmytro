// Оформление страниц о защите данных на всех языках
import React from "react";
import { Box, Link, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";

export const H = ({ children }) => (
    <Typography variant="h6" component="h2" sx={{ mt: 4, mb: 1.5 }}>{children}</Typography>
);
export const H3 = ({ children }) => (
    <Typography variant="subtitle1" component="h3" sx={{ mt: 2, mb: 1, fontWeight: 600 }}>{children}</Typography>
);
export const P = ({ children }) => <Typography sx={{ mb: 1.5 }}>{children}</Typography>;
export const Bullets = ({ items }) => (
    <Box component="ul" sx={{ mt: 0, mb: 1.5, pl: 3, "& li": { mb: 0.5 } }}>
        {items.map((item, i) => <Typography component="li" key={i}>{item}</Typography>)}
    </Box>
);
export const Ext = ({ href, children }) => <Link href={href} target="_blank" rel="noopener noreferrer">{children}</Link>;

// Cookies и записи в браузере: columns — подписи столбцов, rows — { name, type, purpose, duration }
export const StorageTable = ({ columns, rows }) => (
    <Box sx={{ overflowX: "auto", mb: 2 }}>
        <Table size="small">
            <TableHead>
                <TableRow>{columns.map((c) => <TableCell key={c}>{c}</TableCell>)}</TableRow>
            </TableHead>
            <TableBody>
                {rows.map((s) => (
                    <TableRow key={s.name}>
                        <TableCell sx={{ fontFamily: "monospace", whiteSpace: "nowrap" }}>{s.name}</TableCell>
                        <TableCell>{s.type}</TableCell>
                        <TableCell>{s.purpose}</TableCell>
                        <TableCell>{s.duration}</TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    </Box>
);
