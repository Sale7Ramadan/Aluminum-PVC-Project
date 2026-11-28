using System;
using System.Text.Json;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Workshop.Data.Migrations
{
    /// <inheritdoc />
    public partial class InitialWorkshop : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "customers",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    name = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    phone = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: true),
                    address = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    notes = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: true),
                    created_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()"),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_customers", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "materials",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    name = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    category = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    unit = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    cost_price = table.Column<decimal>(type: "numeric(14,4)", precision: 14, scale: 4, nullable: false),
                    sell_price = table.Column<decimal>(type: "numeric(14,4)", precision: 14, scale: 4, nullable: false),
                    calculation_divisor = table.Column<decimal>(type: "numeric(14,4)", precision: 14, scale: 4, nullable: false, defaultValue: 1m),
                    is_active = table.Column<bool>(type: "boolean", nullable: false, defaultValue: true),
                    created_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()"),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_materials", x => x.id);
                    table.CheckConstraint("ck_material_category", "category IN ('profile','glass','accessory')");
                    table.CheckConstraint("ck_material_prices", "cost_price >= 0 AND sell_price >= 0 AND calculation_divisor > 0");
                    table.CheckConstraint("ck_material_unit", "unit IN ('meter','sqm','piece')");
                });

            migrationBuilder.CreateTable(
                name: "projects",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    customer_id = table.Column<long>(type: "bigint", nullable: false),
                    title = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    status = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false, defaultValue: "draft"),
                    currency = table.Column<string>(type: "character varying(3)", maxLength: 3, nullable: false, defaultValue: "USD"),
                    exchange_rate = table.Column<decimal>(type: "numeric(20,8)", precision: 20, scale: 8, nullable: false, defaultValue: 1m),
                    secondary_currency = table.Column<string>(type: "character varying(3)", maxLength: 3, nullable: true),
                    project_profit_type = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false, defaultValue: "none"),
                    project_profit_value = table.Column<decimal>(type: "numeric(16,4)", precision: 16, scale: 4, nullable: false, defaultValue: 0m),
                    discount_amount = table.Column<decimal>(type: "numeric(16,2)", precision: 16, scale: 2, nullable: false, defaultValue: 0m),
                    notes = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: true),
                    created_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()"),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_projects", x => x.id);
                    table.CheckConstraint("ck_project_amounts", "exchange_rate > 0 AND project_profit_value >= 0 AND discount_amount >= 0");
                    table.CheckConstraint("ck_project_profit_type", "project_profit_type IN ('none','percent','fixed')");
                    table.CheckConstraint("ck_project_status", "status IN ('draft','in_progress','completed')");
                    table.ForeignKey(
                        name: "FK_projects_customers_customer_id",
                        column: x => x.customer_id,
                        principalTable: "customers",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "payments",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    project_id = table.Column<long>(type: "bigint", nullable: false),
                    amount = table.Column<decimal>(type: "numeric(16,2)", precision: 16, scale: 2, nullable: false),
                    payment_date = table.Column<DateOnly>(type: "date", nullable: false),
                    note = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_payments", x => x.id);
                    table.CheckConstraint("ck_payment_amount", "amount > 0");
                    table.ForeignKey(
                        name: "FK_payments_projects_project_id",
                        column: x => x.project_id,
                        principalTable: "projects",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "project_items",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    project_id = table.Column<long>(type: "bigint", nullable: false),
                    item_name = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    quantity = table.Column<int>(type: "integer", nullable: false, defaultValue: 1),
                    width_cm = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false),
                    height_cm = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false),
                    layout_json = table.Column<JsonElement>(type: "jsonb", nullable: false),
                    unit_cost_total = table.Column<decimal>(type: "numeric(30,2)", precision: 30, scale: 2, nullable: false),
                    unit_base_sell_total = table.Column<decimal>(type: "numeric(30,2)", precision: 30, scale: 2, nullable: false),
                    item_profit_type = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false, defaultValue: "none"),
                    item_profit_value = table.Column<decimal>(type: "numeric(16,4)", precision: 16, scale: 4, nullable: false, defaultValue: 0m),
                    unit_final_price = table.Column<decimal>(type: "numeric(30,2)", precision: 30, scale: 2, nullable: false),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_project_items", x => x.id);
                    table.CheckConstraint("ck_item_dimensions", "width_cm > 0 AND height_cm > 0 AND quantity > 0");
                    table.CheckConstraint("ck_item_profit", "item_profit_type IN ('none','percent','fixed') AND item_profit_value >= 0");
                    table.ForeignKey(
                        name: "FK_project_items_projects_project_id",
                        column: x => x.project_id,
                        principalTable: "projects",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "project_item_materials",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    project_item_id = table.Column<long>(type: "bigint", nullable: false),
                    material_id = table.Column<long>(type: "bigint", nullable: false),
                    calculated_quantity = table.Column<decimal>(type: "numeric(30,6)", precision: 30, scale: 6, nullable: false),
                    cost_price_snapshot = table.Column<decimal>(type: "numeric(14,4)", precision: 14, scale: 4, nullable: false),
                    sell_price_snapshot = table.Column<decimal>(type: "numeric(14,4)", precision: 14, scale: 4, nullable: false),
                    subtotal_cost = table.Column<decimal>(type: "numeric(30,2)", precision: 30, scale: 2, nullable: false),
                    subtotal_sell = table.Column<decimal>(type: "numeric(30,2)", precision: 30, scale: 2, nullable: false),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_project_item_materials", x => x.id);
                    table.ForeignKey(
                        name: "FK_project_item_materials_materials_material_id",
                        column: x => x.material_id,
                        principalTable: "materials",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_project_item_materials_project_items_project_item_id",
                        column: x => x.project_item_id,
                        principalTable: "project_items",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_payments_project_id",
                table: "payments",
                column: "project_id");

            migrationBuilder.CreateIndex(
                name: "IX_project_item_materials_material_id",
                table: "project_item_materials",
                column: "material_id");

            migrationBuilder.CreateIndex(
                name: "IX_project_item_materials_project_item_id_material_id",
                table: "project_item_materials",
                columns: new[] { "project_item_id", "material_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_project_items_project_id",
                table: "project_items",
                column: "project_id");

            migrationBuilder.CreateIndex(
                name: "IX_projects_customer_id",
                table: "projects",
                column: "customer_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "payments");

            migrationBuilder.DropTable(
                name: "project_item_materials");

            migrationBuilder.DropTable(
                name: "materials");

            migrationBuilder.DropTable(
                name: "project_items");

            migrationBuilder.DropTable(
                name: "projects");

            migrationBuilder.DropTable(
                name: "customers");
        }
    }
}
