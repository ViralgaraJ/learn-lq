package com.viralgaraj.lms.controller;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class AuditControllerTest {

    @Test
    void csvCellsAreQuotedAndCantRunAsSpreadsheetFormulas() {
        assertThat(AuditController.cell(null)).isEmpty();
        assertThat(AuditController.cell("Said \"hi\", left")).isEqualTo("\"Said \"\"hi\"\", left\"");
        assertThat(AuditController.cell("=HYPERLINK(\"x\")")).startsWith("\"'=");
        assertThat(AuditController.cell("-1")).isEqualTo("\"'-1\"");
    }
}
