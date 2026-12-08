// الهدف: ضبط دقة مبلغ الدفعة وحدود الملاحظات وقيد القيمة الموجبة.
// Purpose: Configure payment precision, note limits, and the positive amount constraint.

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Workshop.Business.Entities;

namespace Workshop.Data.Configurations;

internal sealed class PaymentConfiguration : IEntityTypeConfiguration<Payment>
{
    /// <inheritdoc />
    public void Configure(EntityTypeBuilder<Payment> builder)
    {
        builder.ToTable("payments", t => t.HasCheckConstraint("ck_payment_amount", "amount > 0"));
        builder.Property(x => x.Amount).HasPrecision(16, 2);
        builder.Property(x => x.Note).HasMaxLength(500);
        builder.Property<uint>("xmin").IsRowVersion();
    }
}
