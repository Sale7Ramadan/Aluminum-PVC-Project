// الهدف: ربط الزبون بجدوله وضبط أطوال حقول التواصل.
// Purpose: Configure the customer table and contact field lengths.

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Workshop.Business.Entities;

namespace Workshop.Data.Configurations;

internal sealed class CustomerConfiguration : IEntityTypeConfiguration<Customer>
{
    /// <inheritdoc />
    public void Configure(EntityTypeBuilder<Customer> builder)
    {
        builder.ToTable("customers");
        builder.Property(x => x.Name).HasMaxLength(160);
        builder.Property(x => x.Phone).HasMaxLength(60);
        builder.Property(x => x.Address).HasMaxLength(300);
        builder.Property(x => x.Notes).HasMaxLength(2000);
        builder.Property(x => x.CreatedAt).HasDefaultValueSql("now()");
        builder.Property<uint>("xmin").IsRowVersion();
    }
}
